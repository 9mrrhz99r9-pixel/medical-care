const SUPABASE_URL = 'https://lydbzgywnvopvccgzaty.supabase.co/rest/v1/';
const SUPABASE_PUBLISHABLE_KEY = 'ここにsb_publishable_Nz1MBMWrW3wzEcB9IsOz8Q_232qk7gb';

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
