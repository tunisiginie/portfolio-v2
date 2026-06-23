# Supabase Setup Guide

To get your portfolio dashboard working with real authentication and data persistence, follow these steps to set up Supabase.

## 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a free account.
2. Create a new project named `Portfolio Dashboard`.

## 2. Setup the Database
1. In your Supabase dashboard, go to the **SQL Editor**.
2. Click **New query** and paste the following SQL to create your assets table:

```sql
-- Create the assets table
CREATE TABLE assets (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    ticker TEXT,
    shares NUMERIC,
    manual_value NUMERIC,
    pricing_mode TEXT DEFAULT 'MANUAL',
    currency TEXT DEFAULT 'USD',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;

-- Create a policy so users can only access their own data
CREATE POLICY "Users can CRUD own assets" ON assets
    FOR ALL USING (auth.uid() = user_id);
```

3. Click **Run**.

## 3. Configure the App
1. Go to **Project Settings** > **API**.
2. Copy your **Project URL** and **anon public key**.
3. Open `script.js` in your code editor.
4. Replace the values at the top:

```javascript
const SUPABASE_URL = 'your-project-url-here';
const SUPABASE_KEY = 'your-anon-key-here';
```

## 4. Enable Authentication
1. Go to **Authentication** > **Providers**.
2. Ensure **Email** is enabled.
3. (Optional) Disable **Confirm email** if you want users to sign up and login immediately without checking their inbox.

## 5. Deployment
Once you've connected Supabase, you can deploy your frontend to **Vercel** for free:
1. Push your code to GitHub.
2. Go to [vercel.com](https://vercel.com) and import your repository.
3. Deploy!
