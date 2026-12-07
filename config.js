/* Cloud sync settings. Leave both empty to keep data on this device only.
   The anon / publishable key is designed to be public: row-level security in
   Supabase limits each signed-in user to their own data. Never put the
   service_role / secret key here. */
window.WL_CONFIG = {
  supabaseUrl: '',
  supabaseKey: ''
};
