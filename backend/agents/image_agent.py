from .base import BaseAgent
from google import genai
from google.genai import types
import base64

class ImageAgent(BaseAgent):
    def __init__(self, model_name='gemini-3-pro-image-preview'):
        super().__init__(model_name=model_name)
    
    def generate_image(self, prompt: str) -> str:
        try:
            # Gemini 3 Image model uses generate_content, not generate_images
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_modalities=['IMAGE'],
                    image_config=types.ImageConfig(
                        aspect_ratio="16:9",
                        image_size="1K"
                    ),
                )
            )

            # Check for inline image data in the response
            if response.candidates and response.candidates[0].content.parts:
                for part in response.candidates[0].content.parts:
                    if part.inline_data:
                        mime_type = part.inline_data.mime_type or "image/jpeg"
                        b64_data = base64.b64encode(part.inline_data.data).decode('utf-8')
                        return f"data:{mime_type};base64,{b64_data}"
                    
                    # Some models might return executable code or other formats, but for an image model,
                    # we expect inline_data. if text is returned, it failed.
                    if part.text:
                        pass

            return None

        except Exception as e:
            print(f"Image Agent Error: {e}")
            import traceback
            traceback.print_exc()
            return None
