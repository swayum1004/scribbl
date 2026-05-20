import asyncio
import json
import random
import logging
from typing import Dict, List, Set, Optional
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from server.words import WORDS

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ScribblAirServer")

app = FastAPI(title="ScribblAir Server")

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class Player:
    def __init__(self, username: str, websocket: WebSocket):
        self.username: str = username
        self.websocket: WebSocket = websocket
        self.score: int = 0
        self.is_host: bool = False
        self.guessed_correctly: bool = False

    def to_dict(self):
        return {
            "username": self.username,
            "score": self.score,
            "is_host": self.is_host,
            "guessed_correctly": self.guessed_correctly
        }

class Room:
    def __init__(self, code: str):
        self.code: str = code
        self.players: List[Player] = []
        self.drawer: Optional[Player] = None
        self.word: str = ""
        self.round: int = 0
        self.max_rounds: int = 3
        self.timer: int = 0
        self.round_duration: int = 60  # seconds
        self.game_status: str = "LOBBY"  # LOBBY, DRAWING, ROUND_OVER, GAME_OVER
        self.game_loop_task: Optional[asyncio.Task] = None
        self.loop_event: asyncio.Event = asyncio.Event()

    def get_player(self, username: str) -> Optional[Player]:
        for p in self.players:
            if p.username == username:
                return p
        return None

    def remove_player(self, player: Player):
        if player in self.players:
            self.players.remove(player)
            # Reassign host if host left
            if player.is_host and self.players:
                self.players[0].is_host = True
            
            # If player count drops below 2 during a match, abort the game
            if len(self.players) < 2 and self.game_status != "LOBBY":
                self.game_status = "LOBBY"
                if self.game_loop_task:
                    self.game_loop_task.cancel()
                    self.game_loop_task = None
                self.drawer = None
                self.word = ""
                for p in self.players:
                    p.score = 0
                    p.guessed_correctly = False
                
                # Notify lobby of abortion
                asyncio.create_task(self.broadcast({
                    "type": "chat",
                    "data": {
                        "sender": "System",
                        "text": "Game aborted: Not enough players remaining.",
                        "isSystem": True
                    }
                }))
                asyncio.create_task(self.broadcast_game_state())
                return
            
            # If the drawer left, trigger the turn end
            if self.drawer == player:
                self.loop_event.set()  # Break the current timer loop

    def get_obscured_word(self) -> str:
        if not self.word:
            return ""
        # e.g., "apple" -> "_ _ _ _ _" or "_ _ p _ e" with some letters revealed
        # Let's reveal 1 letter for words > 4 chars, 2 letters for words > 7 chars
        revealed_indices = set()
        word_len = len(self.word)
        if word_len > 4:
            # Let's seed a deterministic pseudo-random reveal based on round
            random.seed(self.round + word_len)
            revealed_indices.add(random.randint(0, word_len - 1))
            if word_len > 7:
                revealed_indices.add(random.randint(0, word_len - 1))
            random.seed()  # reset random seed

        obscured = []
        for i, char in enumerate(self.word):
            if char.isspace():
                obscured.append(" ")
            elif i in revealed_indices:
                obscured.append(char)
            else:
                obscured.append("_")
        return " ".join(obscured)

    async def broadcast(self, message: dict, exclude_player: Optional[Player] = None):
        payload = json.dumps(message)
        dead_players = []
        for p in self.players:
            if exclude_player and p == exclude_player:
                continue
            try:
                await p.websocket.send_text(payload)
            except Exception as e:
                logger.error(f"Error broadcasting to {p.username}: {e}")
                dead_players.append(p)
        
        for dp in dead_players:
            self.remove_player(dp)

    async def send_to_player(self, player: Player, message: dict):
        try:
            await player.websocket.send_text(json.dumps(message))
        except Exception as e:
            logger.error(f"Error sending to {player.username}: {e}")
            self.remove_player(player)

    async def broadcast_game_state(self):
        players_list = [p.to_dict() for p in self.players]
        
        # State sent to everyone
        base_state = {
            "type": "game_state",
            "data": {
                "code": self.code,
                "players": players_list,
                "drawer": self.drawer.username if self.drawer else None,
                "round": self.round,
                "max_rounds": self.max_rounds,
                "timer": self.timer,
                "game_status": self.game_status
            }
        }

        # Send state individually to handle hidden words
        for p in self.players:
            state = dict(base_state)
            state["data"] = dict(base_state["data"])
            
            if self.game_status == "DRAWING":
                if p == self.drawer:
                    state["data"]["word"] = self.word
                else:
                    state["data"]["word"] = self.get_obscured_word()
            elif self.game_status in ["ROUND_OVER", "GAME_OVER"]:
                state["data"]["word"] = self.word
            else:
                state["data"]["word"] = ""
                
            await self.send_to_player(p, state)


class ConnectionManager:
    def __init__(self):
        self.rooms: Dict[str, Room] = {}

    def get_or_create_room(self, code: str) -> Room:
        if code not in self.rooms:
            self.rooms[code] = Room(code)
            logger.info(f"Created room: {code}")
        return self.rooms[code]

    def remove_room(self, code: str):
        if code in self.rooms:
            room = self.rooms[code]
            if room.game_loop_task:
                room.game_loop_task.cancel()
            del self.rooms[code]
            logger.info(f"Deleted room: {code}")


manager = ConnectionManager()


async def run_game_loop(room: Room):
    try:
        room.game_status = "DRAWING"
        room.round = 1
        
        while room.round <= room.max_rounds:
            logger.info(f"Room {room.code}: Starting Round {room.round}")
            
            # Loop through each player as the drawer
            for player in list(room.players):
                # Double check player is still in the room
                if player not in room.players:
                    continue
                
                room.drawer = player
                room.word = random.choice(WORDS)
                room.game_status = "DRAWING"
                room.loop_event.clear()
                
                # Reset guess states
                for p in room.players:
                    p.guessed_correctly = False
                
                # Clear all clients' canvas
                await room.broadcast({"type": "clear"})
                
                # Notify lobby of the new turn
                await room.broadcast({
                    "type": "chat",
                    "data": {
                        "sender": "System",
                        "text": f"{player.username} is drawing now!",
                        "isSystem": True
                    }
                })
                
                # Countdown timer
                room.timer = room.round_duration
                while room.timer > 0:
                    await room.broadcast_game_state()
                    
                    # Wait for 1 second or until interrupted (e.g., drawer left, or everyone guessed)
                    try:
                        await asyncio.wait_for(room.loop_event.wait(), timeout=1.0)
                        # If loop_event was set, we break out of the timer
                        break
                    except asyncio.TimeoutError:
                        room.timer -= 1
                    
                    # Check if all guessers got it right
                    guessers = [p for p in room.players if p != room.drawer]
                    if guessers and all(g.guessed_correctly for g in guessers):
                        logger.info(f"Room {room.code}: All guessers guessed correctly.")
                        await room.broadcast({
                            "type": "chat",
                            "data": {
                                "sender": "System",
                                "text": "Everyone guessed the word correctly!",
                                "isSystem": True
                            }
                        })
                        break
                
                # Turn/Round Over
                room.game_status = "ROUND_OVER"
                
                # Award points to drawer if there were correct guesses
                correct_guessers = [p for p in room.players if p != room.drawer and p.guessed_correctly]
                if correct_guessers:
                    # Drawer gets points proportional to how many players guessed
                    drawer_points = 50 + len(correct_guessers) * 15
                    room.drawer.score += drawer_points
                
                await room.broadcast_game_state()
                
                await room.broadcast({
                    "type": "chat",
                    "data": {
                        "sender": "System",
                        "text": f"Round ended! The word was: {room.word.upper()}",
                        "isSystem": True
                    }
                })
                
                # Show scores for 5 seconds
                await asyncio.sleep(5.0)
                
            room.round += 1
            
        # Game Over
        room.game_status = "GAME_OVER"
        # Find winner
        winner = max(room.players, key=lambda p: p.score) if room.players else None
        winner_name = winner.username if winner else "Nobody"
        
        await room.broadcast_game_state()
        await room.broadcast({
            "type": "chat",
            "data": {
                "sender": "System",
                "text": f"Game Over! The winner is {winner_name} with {winner.score if winner else 0} points!",
                "isSystem": True
            }
        })
        
        # Keep game over screen for 8 seconds
        await asyncio.sleep(8.0)
        
        # Reset back to lobby
        room.game_status = "LOBBY"
        room.round = 0
        room.drawer = None
        room.word = ""
        for p in room.players:
            p.score = 0
            p.guessed_correctly = False
            
        await room.broadcast_game_state()
        
    except asyncio.CancelledError:
        logger.info(f"Game loop in room {room.code} was cancelled.")
        room.game_status = "LOBBY"
        room.drawer = None
        room.word = ""
        for p in room.players:
            p.score = 0
            p.guessed_correctly = False
        try:
            # Try to broadcast the final reset state
            # Note: since the task is cancelled, we run this broadcast on the event loop
            asyncio.create_task(room.broadcast_game_state())
        except Exception:
            pass
    except Exception as e:
        logger.error(f"Error in room {room.code} game loop: {e}", exc_info=True)
        room.game_status = "LOBBY"
        room.drawer = None
        room.word = ""
        for p in room.players:
            p.score = 0
            p.guessed_correctly = False
        asyncio.create_task(room.broadcast_game_state())


@app.websocket("/ws/{room_code}/{username}")
async def websocket_endpoint(websocket: WebSocket, room_code: str, username: str):
    await websocket.accept()
    room = manager.get_or_create_room(room_code)
    
    # Check if username is already taken
    if room.get_player(username) is not None:
        await websocket.send_text(json.dumps({
            "type": "error",
            "data": "Username already taken in this room."
        }))
        await websocket.close()
        return

    player = Player(username, websocket)
    
    # If first player, make them host
    if not room.players:
        player.is_host = True
        
    room.players.append(player)
    logger.info(f"Player {username} joined room {room_code}")
    
    # Send current canvas state requests or join messages
    await room.broadcast({
        "type": "chat",
        "data": {
            "sender": "System",
            "text": f"{username} joined the lobby!",
            "isSystem": True
        }
    })
    
    await room.broadcast_game_state()
    
    try:
        while True:
            data_text = await websocket.receive_text()
            message = json.loads(data_text)
            msg_type = message.get("type")
            
            if msg_type == "draw":
                # Relay drawing stroke to all other players
                await room.broadcast({
                    "type": "draw",
                    "data": message.get("data")
                }, exclude_player=player)
                
            elif msg_type == "clear":
                # Relay clear screen to all players
                await room.broadcast({"type": "clear"})
                
            elif msg_type == "chat":
                chat_text = message.get("data", "").strip()
                if not chat_text:
                    continue
                
                # Check if it's a guess in drawing state
                if room.game_status == "DRAWING" and player != room.drawer:
                    # Case insensitive check
                    is_correct = chat_text.lower() == room.word.lower()
                    
                    if is_correct:
                        if not player.guessed_correctly:
                            player.guessed_correctly = True
                            # Calculate speed score
                            speed_bonus = int(100 * (room.timer / room.round_duration))
                            points = 50 + speed_bonus
                            player.score += points
                            
                            # Send success notice to guesser
                            await room.send_to_player(player, {
                                "type": "chat",
                                "data": {
                                    "sender": "System",
                                    "text": f"You guessed the word correctly! (+{points} pts)",
                                    "isSystem": True,
                                    "correct": True
                                }
                            })
                            
                            # Notify room that player guessed (without showing the word)
                            await room.broadcast({
                                "type": "chat",
                                "data": {
                                    "sender": "System",
                                    "text": f"{player.username} guessed the word!",
                                    "isSystem": True,
                                    "correct": True
                                }
                            }, exclude_player=player)
                            
                            await room.broadcast_game_state()
                            
                            # Check if everyone guessed
                            guessers = [p for p in room.players if p != room.drawer]
                            if all(g.guessed_correctly for g in guessers):
                                room.loop_event.set()
                        continue
                
                # Normal chat relay
                # Correct guessers shouldn't broadcast the answer to other guessers
                if room.game_status == "DRAWING" and room.word.lower() in chat_text.lower() and player != room.drawer:
                    # Player is typing the word but didn't guess it exactly or is trying to spoil
                    # Send a warnings message
                    await room.send_to_player(player, {
                        "type": "chat",
                        "data": {
                            "sender": "System",
                            "text": "Your message contains the secret word and was hidden from other players.",
                            "isSystem": True
                        }
                    })
                    continue
                
                await room.broadcast({
                    "type": "chat",
                    "data": {
                        "sender": player.username,
                        "text": chat_text,
                        "isSystem": False
                    }
                })
                
            elif msg_type == "start_game":
                if player.is_host and room.game_status == "LOBBY":
                    if len(room.players) >= 2:
                        room.game_loop_task = asyncio.create_task(run_game_loop(room))
                        logger.info(f"Room {room_code}: Game started by host {username}")
                    else:
                        await room.send_to_player(player, {
                            "type": "chat",
                            "data": {
                                "sender": "System",
                                "text": "Need at least 2 players to start the game.",
                                "isSystem": True
                            }
                        })
                        
    except WebSocketDisconnect:
        logger.info(f"Player {username} disconnected from room {room_code}")
        room.remove_player(player)
        
        # Check if room is empty
        if not room.players:
            manager.remove_room(room_code)
        else:
            await room.broadcast({
                "type": "chat",
                "data": {
                    "sender": "System",
                    "text": f"{username} left the room.",
                    "isSystem": True
                }
            })
            await room.broadcast_game_state()
    except Exception as e:
        logger.error(f"Error handling websocket client {username} in room {room_code}: {e}", exc_info=True)
        room.remove_player(player)
        if not room.players:
            manager.remove_room(room_code)
        else:
            await room.broadcast_game_state()
