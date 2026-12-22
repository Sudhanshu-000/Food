'use client';

import { io, type Socket } from 'socket.io-client';

export function gatewayUrl(): string {
  return (process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:8080').replace(/\/+$/, '');
}

/**
 * Socket.IO client pointed at the gateway `/ws` namespace. Authentication uses
 * the HTTP-only `gkk_access_token` cookie (same host, `withCredentials: true`).
 */
export function createGatewaySocket(): Socket {
  return io(gatewayUrl(), {
    path: '/ws',
    withCredentials: true,
    autoConnect: false,
    transports: ['websocket', 'polling'],
  });
}
