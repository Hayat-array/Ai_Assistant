"""
Multimodal AI Service
Handles processing of images, videos, audio, and documents using Google Gemini API
"""
import os
import base64
import mimetypes
from pathlib import Path
import logging
from typing import Optional, Dict, Any, List
import google.generativeai as genai

logger = logging.getLogger(__name__)

class MultimodalService:
    """Service for processing multimodal content with Gemini AI"""
    
    # List of models to try in order of preference (Free/Fast -> Powerful)
    MODEL_CANDIDATES = [
        'gemini-1.5-flash',           # Standard free tier
        'gemini-1.5-flash-latest',    # Alias
        'gemini-flash-latest',        # Generic alias
        'gemini-2.0-flash-exp',       # Experimental (often free)
        'gemini-1.5-pro',             # Powerful fallback
        'gemini-pro-vision',          # Legacy vision
        'gemini-pro'                  # Legacy text
    ]

    def __init__(self, api_key: str):
        self.api_key = api_key
        genai.configure(api_key=api_key)
        logger.info("Multimodal Service initialized")

    def _generate_with_fallback(self, content_parts: list, prompt: str) -> str:
        """Try generating content with multiple models until successful"""
        errors = []
        
        for model_name in self.MODEL_CANDIDATES:
            try:
                logger.info(f"Attempting with model: {model_name}")
                model = genai.GenerativeModel(model_name)
                response = model.generate_content([prompt, *content_parts])
                return response.text
            except Exception as e:
                error_msg = str(e)
                logger.warning(f"Model {model_name} failed: {error_msg}")
                errors.append(f"{model_name}: {error_msg}")
                
                # If specific 404 or "not supported" error, continue to next model
                if "404" in error_msg or "not found" in error_msg.lower():
                    continue
                # For other errors (like safety), maybe don't retry endlessly, but we'll try robustly here
        
        # If all failed, return a user-friendly error
        return f"I couldn't analyze this file using any available AI models. Please try a different file format on contact support. (Debug: {'; '.join(errors)})"

    def process_image(self, image_data: bytes, prompt: str, filename: str = "") -> str:
        """Process image with fallback"""
        try:
            image_parts = [{
                'mime_type': self._get_mime_type(filename),
                'data': image_data
            }]
            full_prompt = f"{prompt}\n\nImage filename: {filename}" if filename else prompt
            return self._generate_with_fallback(image_parts, full_prompt)
        except Exception as e:
            return f"Error preparing image: {str(e)}"

    def process_video(self, video_data: bytes, prompt: str, filename: str = "") -> str:
        """Process video with fallback"""
        try:
            video_parts = [{
                'mime_type': self._get_mime_type(filename),
                'data': video_data
            }]
            full_prompt = f"{prompt}\n\nVideo filename: {filename}" if filename else prompt
            return self._generate_with_fallback(video_parts, full_prompt)
        except Exception as e:
            return f"Error preparing video: {str(e)}"

    def process_audio(self, audio_data: bytes, prompt: str, filename: str = "") -> str:
        """Process audio with fallback"""
        try:
            audio_parts = [{
                'mime_type': self._get_mime_type(filename),
                'data': audio_data
            }]
            full_prompt = f"{prompt}\n\nAudio filename: {filename}" if filename else prompt
            return self._generate_with_fallback(audio_parts, full_prompt)
        except Exception as e:
            return f"Error preparing audio: {str(e)}"
    
    def process_document(self, file_data: bytes, prompt: str, filename: str = "") -> str:
        """Process document with fallback"""
        try:
            # Text handling remains same for .txt
            if filename.lower().endswith('.txt'):
                text_content = file_data.decode('utf-8', errors='ignore')
                full_prompt = f"{prompt}\n\nDocument content:\n{text_content}"
                # For text, we can also use fallback logic but simpler prompt
                return self._generate_with_fallback([], full_prompt)
            
            doc_parts = [{
                'mime_type': self._get_mime_type(filename),
                'data': file_data
            }]
            full_prompt = f"{prompt}\n\nDocument filename: {filename}" if filename else prompt
            return self._generate_with_fallback(doc_parts, full_prompt)
        except Exception as e:
            return f"Error preparing document: {str(e)}"
    
    def process_file(self, file_data: bytes, prompt: str, filename: str) -> str:
        """
        Auto-detect file type and process accordingly
        
        Args:
            file_data: File bytes
            prompt: User's question or instruction
            filename: Original filename
        
        Returns:
            AI-generated response
        """
        file_ext = Path(filename).suffix.lower()
        
        # Image files
        if file_ext in ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']:
            return self.process_image(file_data, prompt, filename)
        
        # Video files
        elif file_ext in ['.mp4', '.avi', '.mov', '.webm', '.mkv']:
            return self.process_video(file_data, prompt, filename)
        
        # Audio files
        elif file_ext in ['.mp3', '.wav', '.m4a', '.ogg', '.flac']:
            return self.process_audio(file_data, prompt, filename)
        
        # Document files
        elif file_ext in ['.pdf', '.docx', '.txt', '.md']:
            return self.process_document(file_data, prompt, filename)
        
        else:
            return f"Unsupported file type: {file_ext}. Supported types: images (PNG, JPG, GIF, WebP), videos (MP4, AVI, MOV), audio (MP3, WAV, M4A), documents (PDF, DOCX, TXT)"
    
    def _get_mime_type(self, filename: str) -> str:
        """Get MIME type from filename"""
        mime_type, _ = mimetypes.guess_type(filename)
        
        if mime_type:
            return mime_type
        
        # Fallback for common types
        ext = Path(filename).suffix.lower()
        mime_map = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.gif': 'image/gif',
            '.webp': 'image/webp',
            '.mp4': 'video/mp4',
            '.avi': 'video/x-msvideo',
            '.mov': 'video/quicktime',
            '.mp3': 'audio/mpeg',
            '.wav': 'audio/wav',
            '.pdf': 'application/pdf',
            '.txt': 'text/plain',
        }
        
        return mime_map.get(ext, 'application/octet-stream')
    
    def analyze_multiple_files(self, files: List[Dict[str, Any]], prompt: str) -> str:
        """
        Analyze multiple files together
        
        Args:
            files: List of dicts with 'data' and 'filename' keys
            prompt: User's question or instruction
        
        Returns:
            Combined AI analysis
        """
        try:
            results = []
            
            for i, file_info in enumerate(files, 1):
                file_data = file_info['data']
                filename = file_info['filename']
                
                file_prompt = f"File {i}/{len(files)}: {prompt}"
                result = self.process_file(file_data, file_prompt, filename)
                
                results.append(f"**{filename}:**\n{result}")
            
            # Combine results
            combined = "\n\n---\n\n".join(results)
            
            # If multiple files, add summary
            if len(files) > 1:
                summary_prompt = f"Based on the analysis of {len(files)} files above, provide a brief summary:\n\n{combined}"
                summary = self.text_model.generate_content(summary_prompt)
                combined = f"{combined}\n\n---\n\n**Summary:**\n{summary.text}"
            
            return combined
            
        except Exception as e:
            logger.error(f"Error analyzing multiple files: {e}")
            return f"Error analyzing files: {str(e)}"
