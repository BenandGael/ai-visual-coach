# AI Visual Coach

An interactive, Socratic AI Tutor that uses Manim animations and Desmos graphs to help students master complex concepts through real-time multi-modal interaction.

## 🤖 AI Agent Architecture

The system uses a multi-agent orchestration to provide a seamless learning experience:

### 🎙️ Live Teacher (Gemini Multimodal Live)
The core of the interaction. It handles real-time audio and video (whiteboard frames). 
- **Role**: Maintains a Socratic persona, asks guiding questions, and analyzes the student's intuition.
- **Trigger**: When the teacher decides the student needs a visual aid, it calls the `generate_visual_content` tool.

### 🧠 Decision Agent
The orchestration layer for visual aids.
- **Role**: Receives the teacher's request and the current whiteboard/graph state. It determines which specialist agent is best suited to answer the student's query (e.g., "Should I show a graph or a video?").

### 📚 Course Agent
The curriculum manager.
- **Role**: Generates structured syllabi and lesson plans based on a given topic to ensure the lesson follows a logical progression.

### 📄 Context Agent
The material synthesizer.
- **Role**: Analyzes uploaded PDFs (textbooks, notes) and pasted text (syllabi). It extracts verbatim questions and creates a structured lesson summary for the teacher.

### 🛠️ Specialist Agents
- **Manim Agent**: Generates Python code for mathematical animations and renders them into videos.
- **Desmos Agent**: Generates interactive coordinate geometry and function graphs.
- **Text Agent**: Provides structured LaTeX math notes, text explanations, and displays verbatim questions on the board.
- **Image Agent**: Generates illustrations to provide conceptual hints.

## 🔄 The Learning Flow
1. **Initiation**: The **Live Teacher** welcomes the student. If no context exists, it invites the student to upload a syllabus or question paper.
2. **Contextualization**: The **Context Agent** ingests the materials, identifies the subject, and extracts specific practice problems.
3. **Guidance**: The **Live Teacher** reviews the summary and guides the student through the concepts or specific extracted questions one by one.
4. **Visual Aid**: If the student needs a visual boost, the teacher triggers the **Decision Agent**.
5. **Real-time Generation**: The **Specialist Agents** (Manim, Desmos, etc.) generate the necessary content, which is streamed to the whiteboard.

## 🚀 Getting Started

### Prerequisites
- **Docker** and **Docker Compose**
- **Google Gemini API Key** (v1alpha version required)

### Setup
1.  Create a `.env` file in the root directory:
    ```bash
    GEMINI_API_KEY=your_key_here
    ```

2.  **Run with Docker Compose**:
    ```bash
    docker compose up --build -d
    ```

3.  **Access the Application**:
    Open [http://localhost](http://localhost) in your browser.

## 🚧 Roadmap
- **Session Persistence**: Currently, lesson progress and syllabi are stored in-memory (per session). We are moving towards full PostgreSQL persistence for long-term tutoring progress.
- **Improved Latency**: Optimizing the Manim render pipeline for faster visual feedback.
- **Interactive Exercises**: Enabling students to solve the extracted questions directly on the board with real-time AI corrections.

## 🔍 Debugging
To view the backend logs, run:
```bash
docker logs backend --tail 100
```