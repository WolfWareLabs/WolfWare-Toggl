# Galop Toggl

A time tracking web application inspired by Toggl, built with React, TypeScript, and Supabase.

## Features

- **Time Tracking**: Start/stop timers, manual time entry via calendar
- **Calendar View**: Day/Week views with 15-minute block granularity
- **Multi-day Entries**: Support for entries spanning multiple days
- **Admin Dashboard**: User management, department management, analytics
- **Analytics**: Filters, grouping, bar charts, CSV/PDF exports
- **Internationalization**: English and Macedonian support
- **Real-time Sync**: Cross-device timer synchronization

## Tech Stack

- **Frontend**: React + TypeScript + Vite
- **UI**: shadcn/ui + Tailwind CSS
- **State**: TanStack Query + React Context
- **Routing**: React Router v6
- **Backend**: Supabase (PostgreSQL + Auth + Edge Functions)
- **Charts**: Recharts
- **i18n**: react-i18next

## Getting Started

### Prerequisites

- Node.js 20+
- npm or yarn
- Supabase account

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up environment variables:
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Supabase credentials.

4. Run database migrations:
   ```bash
   # Using Supabase CLI
   supabase db push
   ```

5. Start the development server:
   ```bash
   npm run dev
   ```

## Deployment

### Vercel

1. Connect your GitHub repository to Vercel
2. Configure environment variables in Vercel dashboard
3. Push to `main` branch triggers automatic deployment via GitHub Actions

### GitHub Actions

The CI/CD pipeline:
- Runs on push to `main`
- Executes lint, type-check, and tests
- Deploys to Vercel if all checks pass

Required GitHub Secrets:
- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

## Project Structure

```
src/
├── components/     # React components
├── contexts/       # React Context providers
├── hooks/          # Custom hooks
├── lib/            # Utilities (Supabase, i18n)
├── locales/        # Translation files
├── pages/          # Page components
├── services/       # API service functions
└── types/          # TypeScript types

supabase/
├── functions/      # Edge Functions
└── migrations/     # Database migrations
```

## License

ISC
