'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { UserRole } from '@restaurant/shared-types';
import { AdminLoginCard } from '../../components/AdminLoginCard';

export default function AdminLoginPage() {
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('rp_admin_token');
    const rawUser = localStorage.getItem('rp_admin_user');
    if (token && rawUser) {
      try {
        const parsed = JSON.parse(rawUser) as { role?: string };
        if (parsed.role === UserRole.ADMIN || parsed.role === UserRole.MANAGER) {
          router.replace('/');
        }
      } catch {
        // ignore invalid storage
      }
    }
  }, [router]);

  return (
    <AdminLoginCard
      onSuccess={() => {
        router.push('/');
      }}
    />
  );
}
