from .base import BaseAgent
from .prompts import DESMOS_AGENT_SYSTEM_PROMPT
import json

class DesmosAgent(BaseAgent):
    def generate_graph(self, script: str, image: str = None) -> list:
        system_instruction = DESMOS_AGENT_SYSTEM_PROMPT
        
        prompt_content = script
        if image:
            import base64
            from google import genai
            try:
                image_bytes = base64.b64decode(image)
                image_part = genai.types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")
                prompt_content = [script, image_part]
            except Exception as e:
                print(f"Error processing image in DesmosAgent: {e}")

        response = self.generate(
            prompt=prompt_content,
            system_instruction=system_instruction
        )
        
        if not response or not response.candidates:
            return []

        return self._extract_expressions(response.text)

    def _extract_expressions(self, response_text: str) -> list:
        try:
            # Clean up potential markdown formatting
            cleaned_text = response_text.strip()
            if "```" in cleaned_text:
                if "```json" in cleaned_text:
                    cleaned_text = cleaned_text.split("```json")[1].split("```")[0].strip()
                else:
                    cleaned_text = cleaned_text.split("```")[1].strip()
            
            # If still not parsing, try to find the start and end of the array
            try:
                return json.loads(cleaned_text)
            except json.JSONDecodeError:
                start = cleaned_text.find('[')
                end = cleaned_text.rfind(']') + 1
                if start != -1 and end != 0:
                    return json.loads(cleaned_text[start:end])
                raise
        except Exception as e:
            print(f"Error parsing Desmos expressions: {e}\nRaw text: {response_text}")
            return []
