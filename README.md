# Terrifashionworld website

A responsive online catalogue with a private owner dashboard. Built for Netlify using Netlify Functions and Netlify Blobs (no Supabase).

## Included
- Storefront with category browsing, search, product cards and WhatsApp enquiries.
- Categories: Bags, Chains, Earrings, Shoes, Clothes, Perfume, Hair, Kitchen Utensils and Interior.
- Owner dashboard at `/admin.html` (also `/admin`).
- Add, edit, delete, publish/hide products, set prices and stock, and upload photos from a phone gallery.
- Product catalogue is stored in Netlify Blobs, so updates persist after deployment.

## Deploy using GitHub + Netlify
1. Extract this ZIP on your phone or computer.
2. Create a new GitHub repository, for example `terrifashionworld`.
3. Upload the contents of the extracted folder (upload the files inside it, not the ZIP itself) to the repository's `main` branch.
4. In Netlify choose **Add new site → Import an existing project → GitHub**, select the repository and deploy.
5. Build settings: build command `npm install && npm run build`; publish directory `.`. Functions directory is already configured as `netlify/functions`.
6. In Netlify open **Site configuration → Environment variables** and add these three variables:
   - `ADMIN_EMAIL` = the owner's login email
   - `ADMIN_PASSWORD` = a strong private password
   - `SESSION_SECRET` = a long random secret (at least 32 characters)
7. Trigger a fresh deploy after adding the variables.

## Owner dashboard
Open `https://YOUR-SITE.netlify.app/admin.html`, sign in with the email and password set above, and manage products. Product photos are resized in the browser before being saved.

## Important
- Never put the admin password or session secret in public website files or GitHub.
- The first deployment must be completed before the dashboard can save products, because the backend runs on Netlify.
- The flyer date range is not preloaded as a promotion. Update promotions only when the owner has current dates and terms.
- The WhatsApp button currently points to `+234 906 760 4075` from the supplied flyer. Update the number in `index.html` and `assets/store.js` if the business uses a different line.
Updated Terri Fashion World admin deployment.
