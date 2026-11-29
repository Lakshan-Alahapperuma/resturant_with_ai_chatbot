'use client';

import { resolveApiBaseUrl, RestaurantApiClient } from '@restaurant/api-client';

export const apiClient = new RestaurantApiClient({
  baseUrl: () => resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL),
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem('rp_token') : null),
  getCartSession: () => (typeof window !== 'undefined' ? localStorage.getItem('rp_cart_session') : null),
  setCartSession: (token) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('rp_cart_session', token);
    }
  },
});
