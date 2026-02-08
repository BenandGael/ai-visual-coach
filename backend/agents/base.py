import os
from google import genai

class BaseAgent:
    def __init__(self, model_name='gemini-3-flash-preview'):
        self.api_key = os.environ.get("GEMINI_API_KEY")
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY environment variable not set")
        
        self.client = genai.Client(api_key=self.api_key)
        self.model_name = model_name

    @staticmethod
    def process_image_data(image_data):
        if image_data and image_data.startswith('data:image'):
            # Split at the first comma to get the actual base64 data
            _, image_data = image_data.split(',', 1)
        return image_data

    def generate(self, prompt, system_instruction=None, response_schema=None):
        config_args = {}
        if system_instruction:
            config_args['system_instruction'] = system_instruction
        if response_schema:
            config_args['response_mime_type'] = 'application/json'
            config_args['response_schema'] = response_schema

        config = genai.types.GenerateContentConfig(**config_args)

        response = self.client.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=config
        )
        return response
