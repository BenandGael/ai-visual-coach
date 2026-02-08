from .base import BaseAgent
from pydantic import BaseModel
from typing import Optional
from .prompts import DECISION_AGENT_SYSTEM_PROMPT
import base64
from google import genai

class DecisionSchema(BaseModel):
    text_needed: bool
    animation_needed: bool
    graph_needed: bool
    image_needed: bool
    graph_is_3d: Optional[bool]
    animation_script: Optional[str]
    graph_script: Optional[str]
    text_script: Optional[str]
    image_script: Optional[str]

class DecisionAgent(BaseAgent):
    def analyze(self, message: str, image: Optional[str] = None) -> dict:
        system_instruction = DECISION_AGENT_SYSTEM_PROMPT

        try:
            # We use the generate method from BaseAgent, passing the Pydantic model for schema
            prompt_content = message
            if image:
                try:
                    image_bytes = base64.b64decode(image)
                    # Frontend usually sends jpeg for whiteboard frames
                    image_part = genai.types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")
                    prompt_content = [message, image_part]
                except Exception as e:
                    print(f"Error processing image in DecisionAgent: {e}")
                    prompt_content = message

            response = self.generate(
                prompt=prompt_content, 
                system_instruction=system_instruction,
                response_schema=DecisionSchema
            )
            
            # The SDK with response_schema returns a parsed object in specific fields or we might need to parse json if it returns text.
            # Assuming 'parsed' field or similar availability based on SDK version, but usually we get text which we parse.
            # However, google-genai SDK 0.x/1.x patterns might vary.
            # Safe bet: response.text contains the JSON.
            # Actually, the user's original code used 'response.text'. 
            # With response_mime_type='application/json', it should be valid JSON.
            
            import json
            result = json.loads(response.text)
            return result

        except Exception as e:
            print(f"Decision Agent Error: {e}")
            # Fallback: Default to text only
            return {
                "text_needed": True, 
                "animation_needed": False, 
                "graph_needed": False,
                "image_needed": False,
                "animation_script": None, 
                "graph_script": None,
                "text_script": None,
                "image_script": None
            }
