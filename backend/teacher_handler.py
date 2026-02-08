import os
import json
import asyncio
import traceback
import base64
import time
from google import genai
from google.genai import types
from flask import request
from agents.base import BaseAgent
from agents.decision_agent import DecisionAgent
from agents.manim_agent import ManimAgent
from agents.desmos_agent import DesmosAgent
from agents.text_agent import TextAgent
from agents.image_agent import ImageAgent

from agents.prompts import LIVE_TUTOR_SYSTEM_PROMPT

# Persistent storage for session states across WebSocket reconnects
teacher_sessions = {}

ALLOWED_VOICES = {'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede'}
LANGUAGE_NAMES = {
    'en': 'English',
    'es': 'Spanish',
    'fr': 'French',
    'de': 'German',
    'it': 'Italian',
    'pt': 'Portuguese',
    'zh': 'Chinese',
    'ja': 'Japanese',
    'ko': 'Korean',
}

def teacher_ws_handler(ws):
    session_id = request.args.get('sessionId', 'default')
    voice_name = request.args.get('voice', 'Puck')
    language_code = request.args.get('language', 'en')
    start_sensitivity = request.args.get('startSensitivity', 'default')
    end_sensitivity = request.args.get('endSensitivity', 'default')

    if voice_name not in ALLOWED_VOICES:
        voice_name = 'Puck'
    language_name = LANGUAGE_NAMES.get(language_code, 'English')
    
    # Initialize or get existing session state
    if session_id not in teacher_sessions:
        teacher_sessions[session_id] = {
            "current_graph_expressions": [],
            "history_summary": "This is the start of a new conversation.",
            "last_frame": None,
            "syllabus": None,
            "is_started": False,
            "session_history": []
        }
    
    session_state = teacher_sessions[session_id]
    # Ensure flag is reset on new connection in case of previous crash/disconnect
    session_state["is_generating"] = False
    
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        print("Error: GEMINI_API_KEY not found")
        ws.close()
        return

    client = genai.Client(api_key=api_key, http_options={'api_version': 'v1alpha'})
    
    # Initialize agents once per session to reduce overhead
    decision_agent = DecisionAgent()
    manim_agent = ManimAgent()
    desmos_agent = DesmosAgent()
    text_agent = TextAgent()
    image_agent = ImageAgent()

    model_id = "gemini-2.5-flash-native-audio-preview-12-2025" 
    system_prompt = LIVE_TUTOR_SYSTEM_PROMPT.format(history_summary=session_state['history_summary'])

    # Add language instruction
    if language_code != 'en':
        system_prompt += f"\n\n### LANGUAGE INSTRUCTION:\nYou MUST speak and respond in {language_name}. All your verbal responses should be in {language_name}."

    if session_state.get("syllabus"):
        system_prompt += f"\n\n### ACTIVE COURSE SYLLABUS/CONTEXT:\n{session_state['syllabus']}"

    # Map sensitivity settings to API values
    sensitivity_map = {
        'low': 'LOW',
        'default': 'DEFAULT',
        'high': 'HIGH'
    }
    start_sens = sensitivity_map.get(start_sensitivity, 'DEFAULT')
    end_sens = sensitivity_map.get(end_sensitivity, 'DEFAULT')

    # Build automatic activity detection config
    aad_config = types.AutomaticActivityDetection(
        silence_duration_ms=1000,
    )
    # Add sensitivity settings if not default
    if start_sensitivity != 'default':
        aad_config.start_of_speech_sensitivity = f"START_SENSITIVITY_{start_sens}"
    if end_sensitivity != 'default':
        aad_config.end_of_speech_sensitivity = f"END_SENSITIVITY_{end_sens}"

    config = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name=voice_name
                )
            )
        ),
        generation_config=types.GenerationConfig(
            temperature=0.7,
            top_p=0.95,
        ),
        system_instruction=system_prompt,
        tools=[
            types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(
                        name="generate_visual_content",
                        description="Call this to generate a mathematical animation (Manim) or a complex graph (Desmos).",
                        parameters=types.Schema(
                            type="OBJECT",
                            properties={
                                "description": types.Schema(
                                    type="STRING",
                                    description="Detailed description of the visual required."
                                )
                            },
                            required=["description"]
                        )
                    ),
                    types.FunctionDeclaration(
                        name="save_lesson_progress",
                        description="Call this to save important lesson progress. Provide a summary of the lesson so far.",
                        parameters=types.Schema(
                            type="OBJECT",
                            properties={
                                "summary": types.Schema(
                                    type="STRING",
                                    description="A concise summary of the conversation and progress."
                                )
                            },
                            required=["summary"]
                        )
                    )
                ]
            )
        ],
        realtime_input_config=types.RealtimeInputConfig(
            automatic_activity_detection=aad_config
        )
    )

    async def handle_io():
        last_image_time = 0
        try:
            async with client.aio.live.connect(model=model_id, config=config) as session:
                stop_event = asyncio.Event()
                send_queue = asyncio.Queue() # Frontend WS queue
                gemini_send_queue = asyncio.Queue() # Gemini session queue

                # Dedicated sender task for WebSocket (since ws is not thread-safe)
                async def ws_sender():
                    try:
                        while not stop_event.is_set():
                            data = await send_queue.get()
                            try:
                                await asyncio.get_event_loop().run_in_executor(None, ws.send, data)
                            except Exception as e:
                                print(f"WS Sender Error: {e}")
                                stop_event.set()
                            send_queue.task_done()
                    except Exception as e:
                        print(f"WS Sender Task Exit: {e}")

                # Sequential sender for Gemini to prevent 1008/1011 concurrency issues
                async def gemini_sender():
                    try:
                        while not stop_event.is_set():
                            # Each item is (input_data, end_of_turn)
                            item = await gemini_send_queue.get()
                            input_data, eot = item
                            try:
                                # Ensure we don't send to a closed session
                                if not stop_event.is_set():
                                    await session.send(input=input_data, end_of_turn=eot)
                            except Exception as e:
                                print(f"Gemini Sender Error: {e}")
                                stop_event.set()
                            gemini_send_queue.task_done()
                    except Exception as e:
                        print(f"Gemini Sender Task Exit: {e}")

                async def receive_from_gemini():
                    try:
                        while not stop_event.is_set():
                            async for response in session.receive():
                                if stop_event.is_set(): break
                                
                                # Handle tool calls immediately
                                if response.tool_call:
                                    asyncio.create_task(handle_tool_calls(response.tool_call, session))
                                    # Do not continue; we want to process any accompanying server_content

                                server_content = response.server_content
                                if server_content:
                                    if server_content.model_turn:
                                        for part in server_content.model_turn.parts:
                                            if part.inline_data:
                                                send_queue.put_nowait(part.inline_data.data)

                                    if server_content.turn_complete:
                                        # You can send a turn-end signal to frontend if needed
                                        # send_queue.put_nowait(json.dumps({"type": "turn_complete"}))
                                        pass

                                    if server_content.interrupted:
                                        # Clear the backend queue to stop sending stale audio
                                        while not send_queue.empty():
                                            try:
                                                send_queue.get_nowait()
                                            except asyncio.QueueEmpty:
                                                break
                                        send_queue.put_nowait(json.dumps({"type": "interrupted"}))
                                
                            if not stop_event.is_set():
                                await asyncio.sleep(0.1)

                    except Exception as e:
                        print(f"Gemini Receiver Error: {e}")
                        traceback.print_exc()
                    finally:
                        stop_event.set()

                async def handle_tool_calls(tool_call, session):
                    try:
                        function_responses = []
                        for call in tool_call.function_calls:
                            if call.name == "save_lesson_progress":
                                summary = call.args.get("summary")
                                session_state["history_summary"] = summary
                                function_responses.append(types.FunctionResponse(
                                    name=call.name,
                                    id=call.id,
                                    response={"status": "success", "message": "Lesson progress saved."}
                                ))
                            
                            elif call.name == "generate_visual_content":
                                if session_state.get("is_generating"):
                                    function_responses.append(types.FunctionResponse(
                                        name=call.name,
                                        id=call.id,
                                        response={"status": "error", "message": "Visual generation already in progress."}
                                    ))
                                    continue
                                
                                session_state["is_generating"] = True
                                desc = call.args.get("description")
                                
                                # Enhance description with recent user context
                                history = session_state.get("session_history", [])
                                # Get last 3 user messages to provide context
                                user_msgs = [m["content"] for m in history if m["role"] == "user"][-3:]
                                transcript_context = "\n".join([f"- User: {msg}" for msg in user_msgs])
                                
                                enhanced_desc = f"Context from recent user chat:\n{transcript_context}\n\nVisual Request Description: {desc}"
                                
                                try:
                                    send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is thinking..."}))
                                    
                                    def process_visuals():
                                        nonlocal decision_agent
                                        context = ""
                                        current_graph_expressions = session_state.get("current_graph_expressions")
                                        if current_graph_expressions:
                                            context = f"\nCURRENT GRAPH STATE (expressions): {json.dumps(current_graph_expressions)}\nIf the user wants to amend it, modify these expressions."
                                        return decision_agent.analyze(enhanced_desc + context, image=session_state.get("last_frame"))
                                    
                                    start_thinking = time.time()
                                    decision = await asyncio.get_event_loop().run_in_executor(None, process_visuals)
                                    thinking_duration = time.time() - start_thinking
                                    print(f"AI Step: Decision/Thinking took {thinking_duration:.2f} seconds")
                                    result_data = {"status": "success"}

                                    # Individual wrappers to catch errors per task
                                    async def run_task(coro_or_func, task_name, msg_type=None, is_func=True):
                                        try:
                                            start_task = time.time()
                                            if is_func:
                                                result = await asyncio.get_event_loop().run_in_executor(None, coro_or_func)
                                            else:
                                                result = await coro_or_func
                                            duration = time.time() - start_task
                                            print(f"AI Step: {task_name} took {duration:.2f} seconds")
                                            
                                            if result and msg_type:
                                                if msg_type == "video":
                                                    send_queue.put_nowait(json.dumps({"type": "video", "url": result}))
                                                elif msg_type == "graph":
                                                    session_state["current_graph_expressions"] = result
                                                    send_queue.put_nowait(json.dumps({"type": "graph", "data": result}))
                                                elif msg_type == "text":
                                                    send_queue.put_nowait(json.dumps({"type": "text", "content": result}))
                                                elif msg_type == "image":
                                                    send_queue.put_nowait(json.dumps({"type": "image", "url": result}))
                                            elif not result and msg_type == "video" and decision.get('animation_needed'):
                                                send_queue.put_nowait(json.dumps({"type": "failed", "reason": "Manim rendering failed", "subType": "video"}))
                                            
                                            return result
                                        except Exception as e:
                                            print(f"Task error in {task_name}: {e}")
                                            return None

                                    tasks = []
                                    # Task 0: Animation (Manim)
                                    if decision.get('animation_needed'):
                                        send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is creating animation...", "subType": "video"}))
                                        def render_manim():
                                            nonlocal manim_agent
                                            # First attempt
                                            code = manim_agent.generate_code(decision.get('animation_script'), image=session_state.get("last_frame"))
                                            url, error = manim_agent.render_video(code)
                                            
                                            # Self-healing retry
                                            if not url and error:
                                                print(f"Manim: First attempt failed. Retrying with error context: {error[:100]}...")
                                                send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is fixing animation error...", "subType": "video"}))
                                                code = manim_agent.generate_code(
                                                    decision.get('animation_script'), 
                                                    image=session_state.get("last_frame"),
                                                    previous_error=error,
                                                    previous_code=code
                                                )
                                                url, error = manim_agent.render_video(code)
                                            
                                            return url
                                        tasks.append(run_task(render_manim, "Animation (Manim)", "video"))
                                    else:
                                        tasks.append(asyncio.sleep(0, result=None))

                                    # Task 1: Graph (Desmos)
                                    if decision.get('graph_needed'):
                                        send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is sketching...", "subType": "graph"}))
                                        def generate_graph():
                                            nonlocal desmos_agent
                                            expressions = desmos_agent.generate_graph(decision.get('graph_script'), image=session_state.get("last_frame"))
                                            return {"expressions": expressions, "is_3d": decision.get("graph_is_3d", False)}
                                        tasks.append(run_task(generate_graph, "Graph (Desmos)", "graph"))
                                    else:
                                        tasks.append(asyncio.sleep(0, result=None))

                                    # Task 2: Text (LaTeX)
                                    if decision.get('text_needed'):
                                        send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is writing...", "subType": "text"}))
                                        def generate_text():
                                            nonlocal text_agent
                                            return text_agent.generate_response(desc, instruction=decision.get('text_script'), image=session_state.get("last_frame"))
                                        tasks.append(run_task(generate_text, "Text (LaTeX)", "text"))
                                    else:
                                        tasks.append(asyncio.sleep(0, result=None))
                                    
                                    # Task 3: Image (Static)
                                    if decision.get('image_needed'):
                                        send_queue.put_nowait(json.dumps({"type": "processing", "message": "Agent is drawing...", "subType": "image"}))
                                        def generate_image():
                                            nonlocal image_agent
                                            return image_agent.generate_image(decision.get('image_script'))
                                        tasks.append(run_task(generate_image, "Image (Static)", "image"))
                                    else:
                                        tasks.append(asyncio.sleep(0, result=None))

                                    results = await asyncio.gather(*tasks)
                                    video_url, graph_data, text_content, image_data = results
                                    
                                    if video_url:
                                        result_data["animation"] = f"Sent. URL: {video_url}"
                                    elif decision.get('animation_needed'):
                                        result_data["animation"] = "Failed to render."
                                    
                                    if graph_data:
                                        result_data["graph_content"] = graph_data
                                    
                                    if text_content:
                                        result_data["whiteboard_text_content"] = text_content
                                    
                                    if image_data:
                                        result_data["image_content"] = "Sent generated image."

                                    function_responses.append(types.FunctionResponse(
                                        name=call.name,
                                        id=call.id,
                                        response=result_data
                                    ))
                                    session_state["is_generating"] = False
                                except Exception as e:
                                    print(f"Error processing visual tool: {e}")
                                    traceback.print_exc()
                                    function_responses.append(types.FunctionResponse(
                                        name=call.name,
                                        id=call.id,
                                        response={"error": str(e)}
                                    ))
                                    session_state["is_generating"] = False
                        
                        if function_responses:
                            await gemini_send_queue.put((types.LiveClientToolResponse(function_responses=function_responses), True))
                    except Exception as e:
                        print(f"Error in handle_tool_calls: {e}")

                # Start background tasks
                sender_task = asyncio.create_task(ws_sender())
                gemini_sender_task = asyncio.create_task(gemini_sender())
                receiver_task = asyncio.create_task(receive_from_gemini())

                # Trigger the model to speak or resume
                if not session_state.get("is_started"):
                    await gemini_send_queue.put(("The student has joined. Start the session following your INITIATION protocol.", True))
                    session_state["is_started"] = True
                else:
                    resume_msg = (
                        f"The student is back. RESUME the session based on the 'LAST SAVED CONTEXT'.\n"
                        f"Current Summary: {session_state['history_summary']}\n"
                        "Do NOT introduce yourself again. Just say: 'I'm back. Let's continue where we left off.' or similar, and ask the next small question."
                    )
                    await gemini_send_queue.put((resume_msg, True))


                try:
                    while not stop_event.is_set():
                        data = await asyncio.get_event_loop().run_in_executor(None, ws.receive)
                        if data is None:
                            print("WS Receiver: Received None (WS closed by client)")
                            break
                        
                        if isinstance(data, bytes):
                            # Audio data from frontend. Use RealtimeInput for schema safety.
                            await gemini_send_queue.put((types.LiveClientRealtimeInput(
                                media_chunks=[types.Blob(data=data, mime_type="audio/pcm;rate=16000")]
                            ), False))
                        else:
                            try:
                                msg = json.loads(data)
                                if isinstance(msg, dict) and msg.get('type') == 'image':
                                    # Multimodal frame from whiteboard
                                    image_base64 = BaseAgent.process_image_data(msg.get('data'))
                                    session_state["last_frame"] = image_base64 # Store for tools
                                    if image_base64:
                                        # Throttle image frames to prevent 1008 policy violations (2.0s = 0.5fps)
                                        current_time = time.time()
                                        if current_time - last_image_time > 2.0:
                                            try:
                                                image_bytes = base64.b64decode(image_base64)
                                                await gemini_send_queue.put((types.LiveClientRealtimeInput(
                                                    media_chunks=[types.Blob(data=image_bytes, mime_type="image/jpeg")]
                                                ), False))
                                                last_image_time = current_time
                                            except Exception as e:
                                                print(f"Error decoding/sending image: {e}")
                                elif isinstance(msg, dict) and msg.get('type') == 'syllabus_update':
                                    content = msg.get('content')
                                    session_state["syllabus"] = content
                                    # Update history summary so it persists across mic toggles
                                    session_state["history_summary"] += f"\n[SYLLABUS UPDATE]: {content}"
                                    await gemini_send_queue.put((f"SYSTEM UPDATE: New context provided: {content}. You MUST acknowledge this by stating the Course Title defined in the context, then asking if the student has specific questions.", True))
                                else:
                                    await gemini_send_queue.put((json.dumps(msg) if isinstance(msg, dict) else str(msg), False))
                            except json.JSONDecodeError:
                                await gemini_send_queue.put((str(data), False))
                            except Exception as e:
                                print(f"WS Receiver: Error processing text msg: {e}")
                except Exception as e:
                    print(f"WS Receiver Error: {e}")
                finally:
                    stop_event.set()
                    receiver_task.cancel()
                    gemini_sender_task.cancel()

        except Exception as e:
            print(f"Session Error: {e}")
            traceback.print_exc()
        finally:
            print("WebSocket Connection Closed")

    # Run the async handler in the current thread
    asyncio.run(handle_io())
