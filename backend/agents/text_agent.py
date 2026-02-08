from .base import BaseAgent
from .prompts import TEXT_AGENT_SYSTEM_PROMPT
import base64
from google import genai

class TextAgent(BaseAgent):
    def generate_response(self, message: str, instruction: str = None, image: str = None, context: dict = None) -> str:
        
        system_instruction = TEXT_AGENT_SYSTEM_PROMPT
        
        # Build prompt from instruction, message, and context
        full_prompt = f"User Message: {message}\n"
        
        if context:
            full_prompt += f"\nCONTEXT (Other Agents): {context}\n"
            
        if instruction:
            full_prompt += f"\nInstruction: {instruction}\n"
        
        prompt_content = full_prompt
        if image:
            try:
                image_bytes = base64.b64decode(image)
                image_part = genai.types.Part.from_bytes(data=image_bytes, mime_type="image/png")
                prompt_content = [full_prompt, image_part]
            except Exception as e:
                print(f"Error processing image in TextAgent: {e}")
                prompt_content = full_prompt

        response = self.generate(
            prompt=prompt_content,
            system_instruction=system_instruction
        )
        
        if not response or not response.candidates:
            return ""

        return response.text
