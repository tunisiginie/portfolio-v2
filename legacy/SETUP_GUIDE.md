# Complete Setup Guide - Portfolio Dashboard Backend Integration

## File Structure Created

```
portfolio-dashboard/
├── frontend/
│   ├── frontendApi.js          ✅ Created
│   └── script.js.patch          ✅ Created (instructions for patching)
├── server/                      ✅ Created earlier
│   ├── index.js
│   ├── middleware/
│   │   ├── auth.js
│   │   └── rateLimit.js
│   └── routes/
│       ├── auth.js
│       └── me.js
├── prisma/
│   └── schema.prisma            ✅ Created
├── package.json                 ✅ Created
├── .env.example                 ✅ Created
├── .gitignore                   ✅ Created
└── README.md                    ✅ Created
```

## Step-by-Step Setup

### Step 1: Install Dependencies

```bash
cd portfolio-dashboard
npm install
```

### Step 2: Database Setup

1. Create PostgreSQL database:
```bash
createdb portfolio_db
```

2. Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

3. Edit `.env` and update:
```env
DATABASE_URL="postgresql://YOUR_USERNAME:YOUR_PASSWORD@localhost:5432/portfolio_db?schema=public"
JWT_SECRET="generate-a-random-secret-key-here"
```

### Step 3: Run Database Migrations

```bash
npm run prisma:generate
npm run prisma:migrate
```

### Step 4: Start Backend Server

```bash
npm run dev
```

Server will run on `http://localhost:3001`

### Step 5: Frontend Integration

#### 5a. Update index.html

In your `index.html`, change line 372 from:
```html
<script src="script.js"></script>
```

To:
```html
<script src="frontendApi.js"></script>
<script src="script.js"></script>
```

#### 5b. Apply Patches to script.js

Open `frontend/script.js.patch` and replace the corresponding functions in your `script.js`:

1. Replace `checkAuthStatus()` (around line 99)
2. Replace `handleAuth()` (around line 112)
3. Delete `signUp()` and `signIn()` functions (lines 136-194)
4. Replace `logout()` (around line 196)
5. Replace `loadUserPortfolio()` (around line 265)
6. Replace `saveUserPortfolio()` (around line 315)
7. Replace `handleAssetSubmit()` (around line 511) - add async/await and API call
8. Replace `removeAsset()` (around line 946)
9. Replace `syncPortfolio()` (around line 961)

#### 5c. Copy frontendApi.js

Copy `frontend/frontendApi.js` to the same directory as your `index.html` and `script.js`.

### Step 6: Test the Integration

1. Start backend: `npm run dev` (port 3001)
2. Serve frontend: Use any static server on port 3000 (or update FRONTEND_URL in .env)
3. Open browser to frontend
4. Click profile icon → Sign Up with email/password
5. Add an asset → Should save to database
6. Refresh page → Assets should persist

## Verification Checklist

- [ ] Backend server running on port 3001
- [ ] Database connection successful
- [ ] Prisma migrations completed
- [ ] frontendApi.js loaded before script.js
- [ ] All script.js functions patched
- [ ] Can sign up new user
- [ ] Can sign in existing user
- [ ] Can add asset (saves to database)
- [ ] Can view assets after page refresh
- [ ] Can delete asset
- [ ] Can sync portfolio

## Troubleshooting

### "frontendApi is undefined"
- Ensure `frontendApi.js` is loaded before `script.js` in HTML
- Check browser console for script loading errors

### "Failed to fetch" or CORS errors
- Verify backend is running on port 3001
- Check FRONTEND_URL in .env matches your frontend URL
- Ensure CORS is enabled in server/index.js

### "Authentication required" errors
- Check that token is stored: `localStorage.getItem('portfolio_token')`
- Verify JWT_SECRET is set in .env
- Check token hasn't expired

### Database connection errors
- Verify PostgreSQL is running
- Check DATABASE_URL format in .env
- Ensure database exists: `psql -l`

## Next Steps

1. Test all functionality
2. Update API_BASE_URL in frontendApi.js if backend is on different port/domain
3. Consider adding error handling UI
4. Add loading states for API calls
5. Implement token refresh if needed


