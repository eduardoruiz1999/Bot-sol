import { Injectable } from '@angular/core';
import { GoogleGenAI, GenerateContentResponse } from '@google/genai';

@Injectable({
  providedIn: 'root',
})
export class GeminiService {
  private ai: GoogleGenAI | null = null;

  constructor() {
    // IMPORTANT: This relies on `process.env.API_KEY` being set in the environment
    // where the application is built or served.
    const apiKey = process.env.API_KEY;
    if (apiKey) {
      this.ai = new GoogleGenAI({ apiKey });
    } else {
      console.error("API_KEY environment variable not set. Gemini Service will not work.");
    }
  }

  async generateResponse(prompt: string): Promise<string> {
    if (!this.ai) {
      throw new Error('Gemini AI client is not initialized. Check API_KEY.');
    }

    try {
      const response: GenerateContentResponse = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });
      
      const text = response.text;
      if (text) {
        return text;
      } else {
        throw new Error('Received an empty response from the API.');
      }
    } catch (error) {
      console.error('Error calling Gemini API:', error);
      // Re-throw a more user-friendly error
      if (error instanceof Error) {
        throw new Error(`Failed to generate response: ${error.message}`);
      }
      throw new Error('An unknown error occurred while contacting the AI service.');
    }
  }

  async *generateResponseStream(prompt: string): AsyncGenerator<string> {
    if (!this.ai) {
      throw new Error('Gemini AI client is not initialized. Check API_KEY.');
    }

    try {
      const response = await this.ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });

      for await (const chunk of response) {
        yield chunk.text;
      }
    } catch (error) {
      console.error('Error streaming from Gemini API:', error);
      if (error instanceof Error) {
        throw new Error(`Failed to generate response stream: ${error.message}`);
      }
      throw new Error('An unknown error occurred while streaming from the AI service.');
    }
  }
}