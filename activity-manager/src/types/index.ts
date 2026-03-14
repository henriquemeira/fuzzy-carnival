// Types for the Activity Management System

export type Role = 'gestor' | 'tecnico' | 'key_user' | 'observador';

export type Priority = 'baixo' | 'medio' | 'alto' | 'critico';

export type Status = 
  | 'aberto'
  | 'em_andamento'
  | 'pendente'
  | 'aguardando_no_cliente'
  | 'aguardando_em_terceiros'
  | 'em_desenvolvimento'
  | 'aguardando_comercial'
  | 'finalizado';

export type ScheduleIndicator = 'no_prazo' | 'atrasado';

export interface User {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  gestor_id: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  role: Role;
  invited_email: string | null;
  invitation_token: string | null;
  invitation_accepted: boolean;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  project_id: string;
  subject: string;
  description: string;
  responsible_technical_id: string | null;
  responsible_functional_id: string | null;
  activation_date: string;
  due_date: string | null;
  completion_date: string | null;
  priority: Priority;
  status: Status;
  schedule_indicator: ScheduleIndicator;
  aggregated_members: string | null; // JSON array of user IDs
  created_at: string;
  updated_at: string;
}

export interface ActivityHistory {
  id: string;
  activity_id: string;
  user_id: string;
  description: string;
  request: string | null;
  response: string | null;
  is_public: boolean;
  attachments: string | null; // JSON array of attachment URLs
  created_at: string;
}

export interface ActivityNote {
  id: string;
  activity_id: string;
  user_id: string;
  text: string;
  created_at: string;
}

export interface Invitation {
  id: string;
  project_id: string;
  email: string;
  role: Role;
  token: string;
  accepted: boolean;
  expires_at: string;
  created_at: string;
}

// API Request/Response types
export interface CreateProjectRequest {
  name: string;
  description?: string;
}

export interface InviteMemberRequest {
  email: string;
  role: Role;
}

export interface CreateActivityRequest {
  subject: string;
  description: string;
  responsible_technical_id?: string;
  responsible_functional_id?: string;
  activation_date: string;
  due_date?: string;
  priority: Priority;
  status?: Status;
  aggregated_members?: string[];
}

export interface UpdateActivityRequest {
  subject?: string;
  description?: string;
  responsible_technical_id?: string | null;
  responsible_functional_id?: string | null;
  due_date?: string | null;
  priority?: Priority;
  status?: Status;
  aggregated_members?: string[] | null;
}

export interface CreateHistoryRequest {
  description: string;
  request?: string;
  response?: string;
  is_public?: boolean;
  attachments?: string[];
}

export interface CreateNoteRequest {
  text: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
}

export interface AuthResponse {
  user: Omit<User, 'password_hash'>;
  token: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
