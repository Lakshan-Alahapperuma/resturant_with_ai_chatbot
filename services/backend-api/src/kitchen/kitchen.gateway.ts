import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';
import type { OrderDto } from '@restaurant/shared-types';

@WebSocketGateway({
  namespace: '/kitchen',
  cors: { origin: '*' },
})
export class KitchenGateway {
  @WebSocketServer()
  server!: Server;

  emitOrderCreated(order: OrderDto) {
    this.server?.emit('order:created', order);
  }

  emitOrderUpdated(order: OrderDto) {
    this.server?.emit('order:updated', order);
  }
}
