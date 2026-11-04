# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Netlify deployment

The repository's root `netlify.toml` configures Netlify to build the client app
and publish `client/dist`. Its SPA rewrite serves the React app for product and
other client-side routes, including direct visits and page refreshes.

To load the same live catalog and enable API-backed features as local
development, set `VITE_API_URL` in Netlify's environment variables to the
public backend URL ending in `/api`, then trigger a new deploy. For example, a
Render backend will use `https://partyvello-api.onrender.com/api` if Render
assigns the service that hostname; use the actual hostname shown on the Render
service page.

The root `render.yaml` is a Render Blueprint for the Express API. In Render,
create a new Blueprint from this repository and provide `MONGO_URI`,
`ADMIN_GATE_PIN`, and `ADMIN_PASSWORD` when prompted. Use a persistent MongoDB
connection string for `MONGO_URI`. Render generates `JWT_SECRET`, and the
Blueprint allows requests from `https://partyvello.netlify.app`. Once the
service is live, check `https://<your-render-host>/api/health`, then set the
Netlify variable `VITE_API_URL` to `https://<your-render-host>/api` and redeploy
the site.

Without `VITE_API_URL`, the frontend uses its bundled demo catalog and the
same-origin `/api` default, which does not provide a backend by itself.
