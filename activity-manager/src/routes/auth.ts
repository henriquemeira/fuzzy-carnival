import { Hono } from 'hono';
import { createDb, users, projects, projectMembers } from '../db/schema';
import type { Env } from '../types/env';
import type { RegisterRequest, LoginRequest, AuthResponse, ApiResponse } from '../types';

export const authRoutes = new Hono<{ Bindings: Env }>();

// Helper to generate simple hash (in production, use proper password hashing)
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Generate unique ID
function generateId(): string {
  return crypto.randomUUID();
}

// Register new user
authRoutes.post('/register', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const body: RegisterRequest = await c.req.json();
    
    const { email, password, name } = body;
    
    if (!email || !password || !name) {
      return c.json<ApiResponse>({ success: false, error: 'Missing required fields' }, 400);
    }
    
    // Check if user already exists
    const existingUser = await db.select().from(users).where((u) => u.email === email).get();
    
    if (existingUser) {
      return c.json<ApiResponse>({ success: false, error: 'User already exists' }, 409);
    }
    
    const now = new Date().toISOString();
    const userId = generateId();
    const passwordHash = await hashPassword(password);
    
    // Insert new user
    await db.insert(users).values({
      id: userId,
      email,
      passwordHash,
      name,
      createdAt: now,
      updatedAt: now,
    }).run();
    
    // Create simple token (in production, use JWT)
    const token = btoa(JSON.stringify({ userId, email, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }));
    
    const response: AuthResponse = {
      user: { id: userId, email, name, createdAt: now, updatedAt: now },
      token,
    };
    
    return c.json<ApiResponse<AuthResponse>>({ success: true, data: response }, 201);
  } catch (error) {
    console.error('Register error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to register user' }, 500);
  }
});

// Login
authRoutes.post('/login', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const body: LoginRequest = await c.req.json();
    
    const { email, password } = body;
    
    if (!email || !password) {
      return c.json<ApiResponse>({ success: false, error: 'Missing email or password' }, 400);
    }
    
    const user = await db.select().from(users).where((u) => u.email === email).get();
    
    if (!user) {
      return c.json<ApiResponse>({ success: false, error: 'Invalid credentials' }, 401);
    }
    
    const passwordHash = await hashPassword(password);
    
    if (user.passwordHash !== passwordHash) {
      return c.json<ApiResponse>({ success: false, error: 'Invalid credentials' }, 401);
    }
    
    // Create simple token
    const token = btoa(JSON.stringify({ 
      userId: user.id, 
      email: user.email, 
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000 
    }));
    
    const response: AuthResponse = {
      user: { 
        id: user.id, 
        email: user.email, 
        name: user.name,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt 
      },
      token,
    };
    
    return c.json<ApiResponse<AuthResponse>>({ success: true, data: response });
  } catch (error) {
    console.error('Login error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to login' }, 500);
  }
});

// Get current user
authRoutes.get('/me', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const user = await db.select().from(users).where((u) => u.id === payload.userId).get();
    
    if (!user) {
      return c.json<ApiResponse>({ success: false, error: 'User not found' }, 404);
    }
    
    return c.json<ApiResponse<Omit<typeof users.$inferSelect, 'passwordHash'>>>(
      { 
        success: true, 
        data: { 
          id: user.id, 
          email: user.email, 
          name: user.name,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt
        } 
      }
    );
  } catch (error) {
    console.error('Get user error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get user' }, 500);
  }
});
