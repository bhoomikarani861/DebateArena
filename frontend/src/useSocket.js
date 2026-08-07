import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace('/api', '')
  : 'http://localhost:5000';

/**
 * Custom React hook for Socket.IO real-time connection (#14).
 * Auto-joins/leaves group rooms and triggers data refresh on events.
 * 
 * @param {string|null} groupId - Current group ID to join
 * @param {Function} onRefresh - Callback to refresh data when events are received
 * @returns {{ socket: Socket|null }}
 */
export function useSocket(groupId, onRefresh) {
  const socketRef = useRef(null);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[Socket] Connected:', socket.id);
    });

    socket.on('disconnect', () => {
      console.log('[Socket] Disconnected');
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Join/leave group rooms
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !groupId) return;

    socket.emit('join-group', groupId);

    const handleEvent = () => {
      if (refreshRef.current) refreshRef.current();
    };

    socket.on('expense:created', handleEvent);
    socket.on('expense:deleted', handleEvent);
    socket.on('settlement:recorded', handleEvent);
    socket.on('settlement:approved', handleEvent);
    socket.on('settlement:rejected', handleEvent);
    socket.on('comment:added', handleEvent);

    return () => {
      socket.emit('leave-group', groupId);
      socket.off('expense:created', handleEvent);
      socket.off('expense:deleted', handleEvent);
      socket.off('settlement:recorded', handleEvent);
      socket.off('settlement:approved', handleEvent);
      socket.off('settlement:rejected', handleEvent);
      socket.off('comment:added', handleEvent);
    };
  }, [groupId]);

  return { socket: socketRef.current };
}
