
import json
from .base import BaseAgent
from .prompts import COURSE_SYLLABUS_SYSTEM_PROMPT, COURSE_CONTENT_SYSTEM_PROMPT

class CourseAgent(BaseAgent):
    def generate_syllabus(self, topic: str):
        prompt = f"Create a course syllabus for the following topic: {topic}"
        
        response = self.generate(
            prompt=prompt,
            system_instruction=COURSE_SYLLABUS_SYSTEM_PROMPT
        )
        
        try:
            # Clean up potential markdown code blocks
            text = response.text.replace('```json', '').replace('```', '').strip()
            return json.loads(text)
        except Exception as e:
            print(f"Error parsing syllabus JSON: {e}")
            # Attempt to recover or return raw
            return {"error": "Failed to parse syllabus", "raw": response.text}

    def generate_class_content(self, topic: str, class_title: str, class_description: str):
        prompt = (
            f"Topic: {topic}\n"
            f"Class Title: {class_title}\n"
            f"Class Description: {class_description}\n"
            "Generate content now."
        )
        
        response = self.generate(
            prompt=prompt,
            system_instruction=COURSE_CONTENT_SYSTEM_PROMPT
        )
        
        try:
             # Clean up potential markdown code blocks
            text = response.text.replace('```json', '').replace('```', '').strip()
            return json.loads(text)
        except Exception as e:
            print(f"Error parsing class content JSON: {e}")
            return {"error": "Failed to parse class content", "raw": response.text}
