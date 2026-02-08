from .base import BaseAgent
import re
import os
import subprocess
import uuid
import traceback
import textwrap
from .prompts import MANIM_AGENT_SYSTEM_PROMPT

class ManimAgent(BaseAgent):
    def generate_code(self, script: str, image: str = None, previous_error: str = None, previous_code: str = None) -> str:
        if not script:
            return ""
        system_instruction = MANIM_AGENT_SYSTEM_PROMPT
        
        prompt_content = script
        if previous_error and previous_code:
            prompt_content = (
                f"Your previous attempt failed with the following error:\n{previous_error}\n\n"
                f"The code that failed was:\n{previous_code}\n\n"
                f"Please fix the error and provide the corrected version. Original description: {script}"
            )

        if image:
            import base64
            from google import genai
            try:
                image_bytes = base64.b64decode(image)
                image_part = genai.types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")
                if isinstance(prompt_content, list):
                    prompt_content.append(image_part)
                else:
                    prompt_content = [prompt_content, image_part]
            except Exception as e:
                print(f"Error processing image in ManimAgent: {e}")

        response = self.generate(
            prompt=prompt_content,
            system_instruction=system_instruction
        )
        
        if not response or not response.candidates:
            print("Manim: No candidates in response.")
            return ""

        return self._extract_code(response.text)

    def _extract_code(self, response_text: str) -> str:
        code_match = re.search(r'```python(.*?)```', response_text, re.DOTALL)
        if code_match:
            code = code_match.group(1)
            # Use dedent to handle cases where the LLM indents the whole block
            return textwrap.dedent(code).strip()
            
        if "from manim import" in response_text:
            return textwrap.dedent(response_text).strip()
        return ""

    def render_video(self, code: str, output_dir: str = 'static') -> tuple:
        if not code:
            print("Manim: No code provided.")
            return None, "No code provided."
            
        scene_uuid = str(uuid.uuid4())
        scene_filename = f'scene_{scene_uuid}'
        # Use /tmp directory for scene files to avoid them showing up in the repo
        scene_path = f'/tmp/{scene_filename}.py'
        
        # Try to find the class name
        scene_class = "Solution"
        # Search for any class that inherits from Scene or a related base class
        class_match = re.search(r'class\s+(\w+)\((?:Scene|ThreeDScene|LinearTransformationScene|MovingCameraScene|ZoomedScene|VectorScene|ComplexPlaneScene)\):', code)
        if class_match:
            scene_class = class_match.group(1)
            print(f"Manim: Detected class name: {scene_class}")
        else:
            # Fallback search for any class that looks like a Scene
            class_match = re.search(r'class\s+(\w+)\s*\((\w+Scene)\):', code)
            if class_match:
                scene_class = class_match.group(1)
                print(f"Manim: Detected class name via fallback: {scene_class}")
            else:
                print(f"Manim: Could not detect Scene class, defaulting to {scene_class}")

        import tempfile
        import shutil

        with tempfile.TemporaryDirectory() as tmp_dir:
            scene_path = os.path.join(tmp_dir, f'{scene_filename}.py')
            try:
                with open(scene_path, 'w') as f:
                    f.write(code)
                
                print(f"Manim: File created at {scene_path}. Starting subprocess for scene '{scene_class}' in {tmp_dir}...")
                
                result = subprocess.run(
                    [
                        "manim", "render",
                        "-ql",                   
                        "-v", "ERROR",           
                        "--progress_bar", "none", 
                        "--resolution", "480,270",
                        "--frame_rate", "15",
                        "--format", "mp4",
                        scene_path, 
                        scene_class
                    ], 
                    check=True, 
                    capture_output=True,
                    text=True,
                    timeout=60,
                    cwd=tmp_dir    # Run inside the temp directory
                )
                print("Manim: Subprocess finished successfully.")
            except subprocess.TimeoutExpired:
                print("Manim: Rendering timed out after 60s")
                print("--- FAILED CODE ---")
                print(code)
                print("-------------------")
                return None, "Rendering timed out after 60s."
            except subprocess.CalledProcessError as e:
                full_output = f"STDOUT:\n{e.stdout or ''}\nSTDERR:\n{e.stderr or ''}"
                print("Manim: Subprocess failed.")
                print("--- FAILED CODE ---")
                print(code)
                print("--- ERROR OUTPUT ---")
                print(full_output)
                print("--------------------")
                err_msg = e.stderr or e.stdout or "Unknown rendering error"
                return None, err_msg

            # Search for the generated .mp4 in the temp media folder
            base_path = None
            for root, dirs, files in os.walk(os.path.join(tmp_dir, "media")):
                for file in files:
                    if file.endswith(".mp4"):
                        base_path = os.path.join(root, file)
                        break
                if base_path: break
            
            if base_path and os.path.exists(base_path):
                video_filename = f"video_{scene_uuid}.mp4"
                os.makedirs(output_dir, exist_ok=True)
                destination = os.path.join(output_dir, video_filename)
                shutil.move(base_path, destination)
                print(f"Manim: Video successfully moved to {destination}")
                return f"/{destination}", None
            else:
                return None, "Manim output file not found in temp directory."

        return None, "Unexpected error in Manim rendering."
