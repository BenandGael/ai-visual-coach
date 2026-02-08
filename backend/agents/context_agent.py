from .base import BaseAgent
from .prompts import CONTEXT_AGENT_SYSTEM_PROMPT
from google import genai
from google.genai import types
import base64

class ContextAgent(BaseAgent):

    def process_context(self, text_input: str, pdf_files: list) -> str:
        """
        Consolidates text input and PDF files into a single context summary.
        pdf_files: List of tuples (filename, file_bytes) or just file_bytes
        """
        system_instruction = CONTEXT_AGENT_SYSTEM_PROMPT

        prompt_content = []
        if text_input:
            prompt_content.append(f"Instructions/Syllabus: {text_input}")

        for filename, file_data in pdf_files:
            try:
                # Create a Part object for the PDF
                pdf_part = types.Part.from_bytes(
                    data=file_data,
                    mime_type="application/pdf"
                )
                prompt_content.append(f"Context File: {filename}")
                prompt_content.append(pdf_part)
            except Exception as e:
                print(f"Error processing PDF {filename}: {e}")

        if not prompt_content:
            return ""

        prompt_content.append("Please generate the context summary.")

        try:
            response = self.generate(
                prompt=prompt_content,
                system_instruction=system_instruction
            )
            return response.text if response and response.text else "Failed to generate context summary."
        except Exception as e:
            print(f"Context Agent Error: {e}")
            return f"Error analyzing context: {str(e)}"
