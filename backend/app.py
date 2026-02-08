import os
from sqlalchemy import text, inspect

from flask import Flask, request, jsonify, g
from flask_cors import CORS
from flask_sock import Sock
import json
import base64
from agents.context_agent import ContextAgent

from datetime import datetime
from database import SessionLocal, engine, Base
from models import User, Board

# Initialize database tables
Base.metadata.create_all(bind=engine)

# Migration: Add updated_at column if missing
try:
    with engine.connect() as conn:
        inspector = inspect(engine)
        if 'user_boards' in inspector.get_table_names():
            columns = [col['name'] for col in inspector.get_columns('user_boards')]
            if 'updated_at' not in columns:
                print("Migrating: Adding updated_at column to user_boards table")
                conn.execute(text("ALTER TABLE user_boards ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"))
                conn.commit()
except Exception as e:
    print(f"Migration error: {e}")

app = Flask(__name__, static_folder='static')
sock = Sock(app)
app.secret_key = 'dev_secret_key'
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB limit
CORS(app)

os.makedirs('static', exist_ok=True)


# --- Proper DB session management via Flask g ---
def get_db():
    if 'db' not in g:
        g.db = SessionLocal()
    return g.db


@app.teardown_appcontext
def close_db(exception):
    db = g.pop('db', None)
    if db is not None:
        db.close()


@app.route('/api/signup', methods=['POST'])
def signup():
    data = request.json
    username = data.get('username')
    password = data.get('password')

    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400

    db = get_db()
    if db.query(User).filter(User.username == username).first():
        return jsonify({"error": "Username already exists"}), 400

    new_user = User(username=username)
    new_user.set_password(password)
    db.add(new_user)
    db.commit()

    return jsonify({"message": "User created successfully"}), 201


@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    username = data.get('username')
    password = data.get('password')

    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400

    db = get_db()
    user = db.query(User).filter(User.username == username).first()

    if user and user.check_password(password):
        return jsonify({"message": "Login successful", "username": username, "user_id": user.id}), 200

    return jsonify({"error": "Invalid credentials"}), 401


@app.route('/api/logout', methods=['POST'])
def logout():
    return jsonify({"message": "Logged out"}), 200


@app.route('/api/context/upload', methods=['POST'])
def upload_context():
    try:
        text_input = request.form.get('text', '')
        files = request.files.getlist('files')

        pdf_files = []
        for file in files:
            if file.filename.endswith('.pdf'):
                pdf_files.append((file.filename, file.read()))

        agent = ContextAgent()
        summary = agent.process_context(text_input, pdf_files)

        return jsonify({'summary': summary})
    except Exception as e:
        print(f"Error processing context upload: {e}")
        return jsonify({'error': str(e)}), 500


from teacher_handler import teacher_ws_handler


@sock.route('/api/ws/teacher')
def teacher_ws(ws):
    teacher_ws_handler(ws)


@app.route('/api/boards', methods=['GET', 'POST'])
def handle_boards():
    db = get_db()
    if request.method == 'POST':
        data = request.json
        user_id = data.get('user_id')
        title = data.get('title', 'Untitled Board')
        board_data = data.get('data', '{}')

        if not user_id:
            return jsonify({"error": "User ID required"}), 400

        new_board = Board(user_id=user_id, title=title, data=board_data)
        db.add(new_board)
        db.commit()
        return jsonify({"message": "Board saved", "id": new_board.id}), 201

    elif request.method == 'GET':
        user_id = request.args.get('user_id')
        if not user_id:
            return jsonify({"error": "User ID required"}), 400

        boards = db.query(Board).filter(Board.user_id == user_id).order_by(Board.updated_at.desc()).all()
        return jsonify([{
            "id": b.id,
            "title": b.title,
            "created_at": b.created_at.isoformat(),
            "updated_at": b.updated_at.isoformat() if b.updated_at else b.created_at.isoformat()
        } for b in boards]), 200


@app.route('/api/boards/<int:board_id>', methods=['GET', 'PUT', 'DELETE'])
def handle_single_board(board_id):
    db = get_db()
    board = db.query(Board).filter(Board.id == board_id).first()
    if not board:
        return jsonify({"error": "Board not found"}), 404

    if request.method == 'GET':
        return jsonify({
            "id": board.id,
            "title": board.title,
            "data": board.data,
            "created_at": board.created_at.isoformat(),
            "updated_at": board.updated_at.isoformat() if board.updated_at else board.created_at.isoformat()
        })

    elif request.method == 'PUT':
        data = request.json
        if 'data' in data:
            board.data = data['data']
        if 'title' in data:
            board.title = data['title']
        board.updated_at = datetime.utcnow()
        db.commit()
        return jsonify({"message": "Board updated", "id": board.id}), 200

    elif request.method == 'DELETE':
        db.delete(board)
        db.commit()
        return jsonify({"message": "Board deleted"}), 200


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8000)
