# Store Management Software

## Run locally

Start MongoDB, then open a terminal in `Backend` and start the API:

```powershell
npm run dev
```

The backend defaults to `mongodb://127.0.0.1:27017/BIStoremanagement`. To use another MongoDB URI, set `MONGODB_URI` before starting the backend.

In a second terminal, start the frontend:

```powershell
cd Frontend
npm run dev
```

The Vite development server proxies `/api` requests to the backend at `http://127.0.0.1:3000`. If the frontend and backend are hosted separately, set `VITE_API_URL` for the frontend and add the frontend origin to the backend's comma-separated `FRONTEND_ORIGINS` environment variable.

## Purchase products

The purchase page reads and writes Product records through `GET`, `POST`, `PUT`, and `DELETE /api/products`. The existing Product schema field names are preserved. `ProductPrice` is calculated by the backend as the sum of `PurchaseAmount`, `PurchaseLaborcharge`, and `PurchaseTransportationcharge`.

Seller Name and Purchase Date are displayed by the frontend but are not persisted because they are not fields in the current Product schema.
