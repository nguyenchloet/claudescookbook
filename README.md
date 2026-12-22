# Claude's Cookbook

A family cookbook website built with HTML, CSS, and JavaScript to preserve, organize, and share family recipes.

Live site: [www.claudescookbook.com](https://www.claudescookbook.com)

## Features
### Recipe Browsing
- Browse family recipes with a dedicated recipe index.
- View recipe ingredients and preparation instructions.
- Adjust serving sizes and scale ingredient quantities.
- Convert between weight units (lb, kg, and oz).
- Save and access favorite recipes.
- Add and manage custom recipe photos.

### Recipe Importing
- Import recipes from supported public recipe URLs.
- Extract recipe titles, images, serving yields, ingredients, and directions.
- Use a Cloudflare Worker to process recipe imports.

### Community Recipe Submissions
- Submit family recipes through a public submission form.
- Optionally upload recipe photos.
- Complete Cloudflare Turnstile security verification.
- Receive confirmation after successful submission.
- Submissions are stored for administrator review before publication.

### Administration
- Password-protected administrator dashboard.
- Review, edit, approve, and reject submitted recipes.
- Secure administrator sessions with automatic expiration.
- Receive email notifications when new recipes are submitted.

### Recipe Notes
- Share timestamped notes on individual recipes.
Edit or delete notes using private ownership tokens.

## Technologies
### Frontend
- HTML5
- CSS3
- JavaScript
- jQuery
- localstorage
  
### Backend/Infrastructure
- Cloudflare Workers, D1 (SQLite DB), R2 (image storage, Turnstile
- Resent API (email notification of new recipe submissions)

## Security
- Cloudflare Turnstile verification for public recipe submissions.
- Rate limiting for submissions, imports, and administrator login attempts.
- Password-protected administration.
- Hashed administrator session tokens.
- Private image storage.
- Server-side input validation.

## Testing
Manual testing and validation performed for:
- Serving-size adjustments and ingredient scaling.
- Recipe importing and structured recipe data extraction.
- Recipe notes and ownership-based editing.
- Turnstile security verification.
- Reviewing, editing, approving, and rejecting submissions.
- Favorites and browser storage functionality.
- Recipe submission with and without image uploads.
- Administrator authentication and session handling.
- Email notifications through Resend.
