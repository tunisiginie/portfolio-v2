# Portfolio Dashboard - Full Stack Application

A production-ready portfolio dashboard with Node.js backend, PostgreSQL database, and frontend integration.

## Project Structure

```
portfolio-dashboard/
├── frontend/
│   ├── index.html          # Main HTML file
│   ├── script.js           # Frontend logic (needs patching)
│   └── frontendApi.js      # API integration layer
├── server/
│   ├── index.js            # Express server entry point
│   ├── middleware/
│   │   ├── auth.js         # JWT authentication middleware
│   │   └── rateLimit.js    # Rate limiting middleware
│   └── routes/
│       ├── auth.js         # Authentication routes
│       └── me.js           # User & asset management routes
├── prisma/
│   └── schema.prisma       # Database schema
├── package.json
├── .env.example
└── README.md
```

## Tech Stack

- **Backend**: Node.js + Express
- **Database**: PostgreSQL
- **ORM**: Prisma
- **Authentication**: JWT + bcrypt
- **Validation**: Zod
- **CORS**: Enabled for local development

## Setup Instructions

### 1. Prerequisites

- Node.js (v16 or higher)
- PostgreSQL (v12 or higher)
- npm or yarn

### 2. Install Dependencies

```bash
npm install
```

### 3. Database Setup

1. Create a PostgreSQL database:

```bash
# Using psql
createdb portfolio_db

# Or using SQL
psql -U postgres
CREATE DATABASE portfolio_db;
```

2. Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

3. Update `.env` with your database credentials:

```env
DATABASE_URL="postgresql://username:password@localhost:5432/portfolio_db?schema=public"
JWT_SECRET="your-super-secret-jwt-key-change-this-in-production"
```

**Important**: Change `JWT_SECRET` to a strong random string in production!

### 4. Run Prisma Migrations

```bash
# Generate Prisma Client
npm run prisma:generate

# Run migrations (creates tables)
npm run prisma:migrate
```

This will:
- Create the `users` and `assets` tables
- Set up indexes and foreign keys
- Generate Prisma Client for use in your code

### 5. Start the Backend Server

```bash
# Development mode (with auto-reload)
npm run dev

# Production mode
npm start
```

The server will start on `http://localhost:3001` (or the PORT specified in `.env`).

### 6. Frontend Integration

1. **Update `index.html`** - Add `frontendApi.js` before `script.js`:

```html
<script src="frontendApi.js"></script>
<script src="script.js"></script>
```

2. **Apply patches to `script.js`** - Use the functions from `frontend/script.js.patch`:
   - Replace `checkAuthStatus()`
   - Replace `handleAuth()`
   - Replace `logout()`
   - Replace `loadUserPortfolio()`
   - Replace `saveUserPortfolio()`
   - Replace `handleAssetSubmit()`
   - Replace `removeAsset()`
   - Replace `syncPortfolio()`
   - Delete `signUp()` and `signIn()` functions

3. **Serve your frontend** - Use any static file server:
   - Python: `python -m http.server 3000`
   - Node: `npx serve -p 3000`
   - Or your preferred method

## API Endpoints

### Authentication

- `POST /api/auth/signup` - Create new user account
  - Body: `{ email: string, password: string }`
  - Returns: `{ token: string, user: { id, email, createdAt } }`

- `POST /api/auth/login` - Login existing user
  - Body: `{ email: string, password: string }`
  - Returns: `{ token: string, user: { id, email, createdAt } }`

### User Info (Requires Auth)

- `GET /api/me` - Get current user info
  - Headers: `Authorization: Bearer <token>`
  - Returns: `{ id: string, email: string, createdAt: string }`

### Assets (Requires Auth)

- `GET /api/me/assets` - Get all assets for current user
  - Returns: Array of asset objects

- `POST /api/me/assets` - Create new asset
  - Body: `{ category: string, name: string, ticker?: string, quantity?: number, manualValue?: number, pricingMode: "TICKER" | "MANUAL", currency?: string }`
  - Returns: Created asset object

- `PATCH /api/me/assets/:assetId` - Update asset
  - Body: Partial asset object (only fields to update)
  - Returns: Updated asset object

- `DELETE /api/me/assets/:assetId` - Delete asset
  - Returns: 204 No Content

- `POST /api/me/assets/bulk-replace` - Replace all assets
  - Body: `{ assets: Array<Asset> }`
  - Returns: Array of created asset objects

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `JWT_SECRET` | Secret key for JWT signing | Required |
| `JWT_EXPIRES_IN` | JWT expiration time | `7d` |
| `BCRYPT_SALT_ROUNDS` | Bcrypt salt rounds | `10` |
| `PORT` | Server port | `3001` |
| `NODE_ENV` | Environment mode | `development` |
| `FRONTEND_URL` | Frontend URL for CORS | `http://localhost:3000` |

## Development Commands

```bash
# Start development server (with auto-reload)
npm run dev

# Start production server
npm start

# Generate Prisma Client
npm run prisma:generate

# Create and run migration
npm run prisma:migrate

# Open Prisma Studio (database GUI)
npm run prisma:studio

# Reset database (WARNING: deletes all data)
npm run prisma:reset
```

## Security Features

- ✅ Password hashing with bcrypt
- ✅ JWT token authentication
- ✅ Rate limiting on auth routes (5 requests per 15 minutes)
- ✅ Input validation with Zod
- ✅ CORS configuration
- ✅ Password hash never returned in API responses
- ✅ User-scoped asset access (users can only access their own assets)

## Error Handling

The API returns consistent error responses:

```json
{
  "error": "Error message",
  "details": [] // Optional validation details
}
```

Common HTTP status codes:
- `200` - Success
- `201` - Created
- `204` - No Content (delete)
- `400` - Bad Request (validation errors)
- `401` - Unauthorized (missing/invalid token)
- `404` - Not Found
- `409` - Conflict (e.g., email already exists)
- `429` - Too Many Requests (rate limit)
- `500` - Internal Server Error

## Troubleshooting

### Database Connection Issues

- Verify PostgreSQL is running: `pg_isready`
- Check DATABASE_URL format: `postgresql://user:password@host:port/database`
- Ensure database exists: `psql -l`

### Migration Issues

- If migrations fail, try: `npm run prisma:generate` then `npm run prisma:migrate`
- To reset: `npm run prisma:reset` (WARNING: deletes data)

### CORS Issues

- Update `FRONTEND_URL` in `.env` to match your frontend URL
- Check browser console for CORS errors

### Authentication Issues

- Verify JWT_SECRET is set in `.env`
- Check token in localStorage: `localStorage.getItem('portfolio_token')`
- Token expires after 7 days by default (configurable via JWT_EXPIRES_IN)

### Frontend Integration Issues

- Ensure `frontendApi.js` is loaded before `script.js`
- Check browser console for API errors
- Verify backend is running on the correct port (default: 3001)
- Check that `API_BASE_URL` in `frontendApi.js` matches your backend URL

## Production Deployment

1. Set strong `JWT_SECRET` (use a secure random string generator)
2. Set `NODE_ENV=production`
3. Update `FRONTEND_URL` to your production frontend URL
4. Use environment-specific database URL
5. Consider using Redis for rate limiting instead of in-memory
6. Set up proper logging and monitoring
7. Use HTTPS in production
8. Consider adding request size limits

## License

ISC
