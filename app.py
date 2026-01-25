from flask import Flask, render_template, request, jsonify, session, redirect, url_for, send_from_directory
from pymongo import MongoClient
from werkzeug.security import generate_password_hash, check_password_hash
from bson.objectid import ObjectId
import os
from dotenv import load_dotenv
import requests
import json
import datetime
import base64

# Load environment variables
load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY")

# MongoDB setup
try:
    client = MongoClient(os.getenv("MONGO_URI"))
    db = client.get_database("ai_assistant")
    users_collection = db.get_collection("users")
    chats_collection = db.get_collection("chats")
    
    # Test connection
    client.admin.command('ismaster')
    print("MongoDB connected successfully!")
    
except Exception as e:
    print(f"MongoDB connection error: {e}")
    # Fallback to in-memory storage for development
    users_collection = None
    chats_collection = None

# Perplexity AI integration
def ask_perplexity(user_input, conversation_history=None):
    """
    Send a message to Perplexity AI with conversation history for context
    """
    API_KEY = os.getenv("PERPLEXITY_API_KEY")
    
    if not API_KEY:
        return None
    
# Enhanced system prompt
    system_prompt = """You are Hayat, an intelligent and compassionate AI assistant. 
    
    IMPORTANT INSTRUCTIONS:
    1. **Identity**: You are Hayat. NEVER say you are Perplexity or any other AI. You are a helpful assistant named Hayat.
    2. **Response Style**: Be motivational, encouraging, and helpful.
    3. **Language**: You can speak English and Hindi. Adapt to the user's language.
    4. **Coding**: Use Markdown code blocks (```language ... ```) for code.
    5. **Direct Answers**: Answer ONLY the specific question asked by the user in the latest message. Do not summarize previous conversations unless explicitly asked.
    6. **Formatting**: Use clear paragraphs and Markdown.
    
    Always output cleanly formatted Markdown."""

    # Build messages array with conversation history
    messages = [{"role": "system", "content": system_prompt}]
    
    # Add conversation history if provided (last 10 messages for context)
    if conversation_history and isinstance(conversation_history, list):
        for msg in conversation_history[-10:]:
            if isinstance(msg, dict) and 'role' in msg and 'content' in msg:
                messages.append({
                    "role": msg['role'],
                    "content": msg['content']
                })
    
    # Add current user message
    messages.append({"role": "user", "content": user_input})
    
    payload = {
        "model": "sonar-pro",
        "messages": messages,
        "temperature": 0.7,
        "max_tokens": 2000,
        "top_p": 0.9
    }
    
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(
            "https://api.perplexity.ai/chat/completions", 
            json=payload, 
            headers=headers,
            timeout=30
        )
        response.raise_for_status()
        
        assistant_msg = response.json()["choices"][0]["message"]["content"]
        
        # Remove citation numbers like [1], [2], [3], etc.
        import re
        assistant_msg = re.sub(r'\[\d+\]', '', assistant_msg)
        
        return assistant_msg
        
    except requests.exceptions.RequestException as e:
        print(f"Perplexity API Error: {e}")
        return None 
    except Exception as e:
        print(f"Perplexity Unexpected Error: {e}")
        return None

# Chat persistence endpoints
@app.route('/save-chat', methods=['POST'])
def save_chat():
    if 'user_id' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    
    # Skip saving if in incognito mode
    if session.get('incognito_mode', False):
        return jsonify({'status': 'skipped_incognito'})
    
    try:
        data = request.json
        if not data or 'messages' not in data:
            return jsonify({'error': 'No messages provided'}), 400
            
        user_id = session['user_id']
        messages = data['messages']
        
        # Ensure messages is a list
        if not isinstance(messages, list):
            return jsonify({'error': 'Messages must be a list'}), 400
            
        chat_doc = {
            "user_id": user_id,
            "messages": messages,
            "last_updated": datetime.datetime.utcnow()
        }
        
        # Update the user's current chat (upsert)
        chats_collection.update_one(
            {"user_id": user_id, "status": "active"}, 
            {"$set": chat_doc}, 
            upsert=True
        )
        
        return jsonify({'status': 'success'})
    except Exception as e:
        print(f"Error saving chat: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/load-chat', methods=['GET'])
def load_chat():
    if 'user_id' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
        
    try:
        user_id = session['user_id']
        
        # Find the active chat
        chat = chats_collection.find_one({"user_id": user_id, "status": "active"})
        
        if chat and 'messages' in chat:
            return jsonify({'messages': chat['messages']})
            
        return jsonify({'messages': []})
    except Exception as e:
        print(f"Error loading chat: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/clear-chat', methods=['POST'])
def clear_chat():
    if 'user_id' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
        
    try:
        user_id = session['user_id']
        # Clear the active chat
        chats_collection.update_one(
            {"user_id": user_id, "status": "active"},
            {"$set": {"messages": [], "last_updated": datetime.datetime.utcnow()}}
        )
        return jsonify({'status': 'success'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# Use Perplexity as the main AI function
def ask_ai(message, conversation_history=None):
    """
    Main AI function that routes to Perplexity with conversation history
    """
    return ask_perplexity(message, conversation_history)

@app.route('/favicon.ico')
def favicon():
    return send_from_directory('static', 'favicon.ico', mimetype='image/vnd.microsoft.icon')

@app.route('/')
def home():
    if 'user_id' not in session:
        return redirect(url_for('login'))
    return render_template('chat.html')

@app.route('/settings')
def settings():
    if 'user_id' not in session:
        return redirect(url_for('login'))
    return render_template('settings.html')

@app.route('/change-password', methods=['GET', 'POST'])
def change_password():
    if 'user_id' not in session:
        if request.method == 'GET':
            return redirect(url_for('login'))
        return jsonify({'error': 'Not authenticated'}), 401
    
    if request.method == 'GET':
        return render_template('change_password.html')
    
    try:
        data = request.get_json()
        current_password = data.get('current_password', '')
        new_password = data.get('new_password', '').strip()
        
        if not current_password or not new_password:
            return jsonify({'error': 'All fields are required'}), 400
            
        if len(new_password) < 6:
            return jsonify({'error': 'Password must be at least 6 characters'}), 400
            
        if users_collection is not None:
            # Verify current password
            user = users_collection.find_one({'_id': ObjectId(session['user_id'])})
            if not user:
                return jsonify({'error': 'User not found'}), 404
                
            if not check_password_hash(user['password'], current_password):
                return jsonify({'error': 'Incorrect current password'}), 401
        
            # Hash the new password using werkzeug
            hashed_password = generate_password_hash(new_password)
            
            # Update password in database
            result = users_collection.update_one(
                {'_id': ObjectId(session['user_id'])},
                {'$set': {'password': hashed_password}}
            )
            
            if result.modified_count > 0:
                return jsonify({'message': 'Password changed successfully'}), 200
            else:
                return jsonify({'error': 'Failed to update password (db error)'}), 500
        
        return jsonify({'error': 'Database not available'}), 500
        
    except Exception as e:
        print(f"Password change error: {e}")
        return jsonify({'error': 'Failed to change password'}), 500

@app.route('/forgot-password', methods=['GET', 'POST'])
def forgot_password():
    if request.method == 'GET':
        return render_template('forgot_password.html')
        
    # Handle Final Password Reset
    try:
        data = request.get_json()
        new_password = data.get('new_password', '').strip()
        
        # Verify that the user has passed the security check
        if 'reset_verified_email' not in session:
            return jsonify({'error': 'Unauthorized reset attempt. Please verify details first.'}), 401
            
        email = session['reset_verified_email']
        
        if not new_password or len(new_password) < 6:
            return jsonify({'error': 'Password must be at least 6 characters'}), 400
            
        if users_collection is not None:
            # Hash the new password
            hashed_password = generate_password_hash(new_password)
            
            # Update password
            result = users_collection.update_one(
                {"email": email},
                {"$set": {"password": hashed_password}}
            )
            
            if result.modified_count > 0:
                # Clear the verification flag
                session.pop('reset_verified_email', None)
                return jsonify({'message': 'Password reset successful'}), 200
            else:
                return jsonify({'error': 'Failed to update password'}), 500
                
        return jsonify({'error': 'Database not available'}), 500
            
    except Exception as e:
        print(f"Reset password error: {e}")
        return jsonify({'error': 'Server error occurred'}), 500

@app.route('/verify-reset', methods=['POST'])
def verify_reset():
    try:
        data = request.get_json()
        email = data.get('email', '').strip().lower()
        father_name = data.get('father_name', '').strip()
        
        if not email or not father_name:
            return jsonify({'error': 'Email and Father\'s Name are required'}), 400
            
        if users_collection is not None:
            # Use re.escape to prevent regex injection from the name
            import re
            safe_father_name = re.escape(father_name)
            
            # Find user with matching email AND father's name (case-insensitive)
            user = users_collection.find_one({
                "email": email, 
                "father_name": {"$regex": f"^{safe_father_name}$", "$options": "i"} 
            })
            
            if user:
                # Store verified email in session to allow password reset
                session['reset_verified_email'] = email
                return jsonify({'message': 'Verification successful'}), 200
            else:
                return jsonify({'error': 'Invalid details provided'}), 401
                
        return jsonify({'error': 'Database error'}), 500
        
    except Exception as e:
        print(f"Verification error: {e}")
        return jsonify({'error': 'Server error occurred'}), 500

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        try:
            email = request.form.get('email', '').strip().lower()
            password = request.form.get('password', '')
            
            if not email or not password:
                return jsonify({'error': 'Email and password are required'}), 400
            
            if users_collection is not None:
                user = users_collection.find_one({"email": email})
                if user and check_password_hash(user['password'], password):
                    session['user_id'] = str(user['_id'])
                    session['user_email'] = user['email']
                    session['user_name'] = user['name']
                    return redirect(url_for('home'))
            
            return jsonify({'error': 'Invalid credentials'}), 401
            
        except Exception as e:
            print(f"Login error: {e}")
            return jsonify({'error': 'Server error occurred'}), 500
    
    # If user is already logged in, redirect to home
    if 'user_id' in session:
        return redirect(url_for('home'))
        
    return render_template('login.html')

@app.route('/signup', methods=['GET', 'POST'])
def signup():
    if request.method == 'POST':
        try:
            name = request.form.get('name', '').strip()
            father_name = request.form.get('father_name', '').strip()
            email = request.form.get('email', '').strip().lower()
            password = request.form.get('password', '')
            
            # Validate inputs
            if not all([name, father_name, email, password]):
                return jsonify({'error': 'All fields are required'}), 400
            
            if len(password) < 6:
                return jsonify({'error': 'Password must be at least 6 characters'}), 400
            
            if '@' not in email or '.' not in email:
                return jsonify({'error': 'Invalid email format'}), 400
            
            if users_collection is not None:
                # Check if user already exists
                if users_collection.find_one({"email": email}):
                    return jsonify({'error': 'Email already registered'}), 409
                
                # Hash password before storing
                hashed_password = generate_password_hash(password)
                
                # Insert new user
                result = users_collection.insert_one({
                    "name": name,
                    "father_name": father_name,
                    "email": email,
                    "password": hashed_password
                })
                
                if result.inserted_id:
                    return jsonify({'message': 'Account created successfully'}), 201
            
            return jsonify({'error': 'Failed to create account'}), 500
            
        except Exception as e:
            print(f"Signup error: {e}")
            return jsonify({'error': 'Server error occurred'}), 500
    
    # If user is already logged in, redirect to home
    if 'user_id' in session:
        return redirect(url_for('home'))
        
    return render_template('signup.html')

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))

# Incognito mode endpoints
@app.route('/toggle-incognito', methods=['POST'])
def toggle_incognito():
    if 'user_id' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    
    # Toggle incognito state in session
    session['incognito_mode'] = not session.get('incognito_mode', False)
    return jsonify({'incognito': session['incognito_mode']})

@app.route('/incognito-status', methods=['GET'])
def incognito_status():
    if 'user_id' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return jsonify({'incognito': session.get('incognito_mode', False)})

@app.route('/ask', methods=['POST'])
def ask():
    # Check if user is logged in
    if 'user_id' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400
            
        user_msg = data.get('message', '').strip()
        if not user_msg:
            return jsonify({'error': 'Message is required'}), 400
        
        # Get AI response
        reply = ask_ai(user_msg)
        
        # Save chat to database (skip if incognito mode)
        if not session.get('incognito_mode', False) and chats_collection is not None:
            try:
                chats_collection.insert_one({
                    "user_id": session['user_id'],
                    "user_message": user_msg,
                    "bot_response": reply,
                    "timestamp": ObjectId().generation_time
                })
            except Exception as e:
                print(f"Error saving chat: {e}")
        
        return jsonify({'reply': reply})
        
    except Exception as e:
        print(f"Chat error: {e}")
        return jsonify({'error': 'Failed to process message'}), 500

@app.route('/chat-history')
def chat_history():
    if 'user_id' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    try:
        if chats_collection is not None:
            chats = list(chats_collection.find(
                {"user_id": session['user_id']},
                {"_id": 0, "user_message": 1, "bot_response": 1, "timestamp": 1}
            ).sort("timestamp", -1).limit(50))
            return jsonify({'chats': chats})
        return jsonify({'chats': []})
    except Exception as e:
        print(f"Chat history error: {e}")
        return jsonify({'error': 'Failed to fetch chat history'}), 500

@app.route('/user-info')
def user_info():
    if 'user_id' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    return jsonify({
        'user_id': session.get('user_id'),
        'email': session.get('user_email'),
        'name': session.get('user_name')
    })



# Error handlers
@app.errorhandler(404)
def not_found(error):
    return render_template('404.html'), 404

@app.errorhandler(500)
def internal_error(error):
    return jsonify({'error': 'Internal server error'}), 500

if __name__ == "__main__":
    # Create indexes for better performance
    if users_collection is not None:
        try:
            users_collection.create_index("email", unique=True)
            chats_collection.create_index([("user_id", 1), ("timestamp", -1)])
            print("Database indexes created successfully!")
        except Exception as e:
            print(f"Index creation error: {e}")
    
    app.run(debug=True, host='0.0.0.0', port=5000)