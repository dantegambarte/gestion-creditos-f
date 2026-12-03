// Production build for the productcred VPS: `pnpm run build:productcred`.
export const environment = {
  production: true,
  useMocks: false,
  apiBaseUrl: 'https://api.productcred.com.ar/api',
  tokenKey: 'sgcf_token',
  portalTokenKey: 'sgcf_portal_token',
};
