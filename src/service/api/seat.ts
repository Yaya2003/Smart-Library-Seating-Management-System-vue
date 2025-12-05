import { request } from '../request';

export function listSeats(params?: { roomId?: number }) {
  return request<any>({
    url: '/room/seat/list',
    method: 'get',
    params
  });
}

export function pageSeats(params: { page?: number; size?: number; roomId?: number; name?: string }) {
  return request<any>({
    url: '/room/seat/page',
    method: 'get',
    params
  });
}

export function getSeatLayout(roomId: number) {
  return request<any>({
    url: '/room/seat/layout',
    method: 'get',
    params: { roomId }
  });
}

export function getSeatDetail(id: number) {
  return request<any>({
    url: `/room/seat/${id}`,
    method: 'get'
  });
}

export function saveSeat(data: any) {
  return request<any>({
    url: '/room/seat/save',
    method: 'post',
    data
  });
}

export function getSeatQrLink(id: number, baseUrl?: string) {
  return request<any>({
    url: `/room/seat/${id}/qrLink`,
    method: 'get',
    params: { baseUrl }
  });
}

export function refreshSeatQr(id: number) {
  return request<any>({
    url: `/room/seat/${id}/refreshQr`,
    method: 'post'
  });
}

export function updateSeatStatus(id: number, status: number) {
  return request<any>({
    url: `/room/seat/${id}/status`,
    method: 'patch',
    params: { status }
  });
}

export function addFromLayout(data: {
  roomId: number;
  rowNo: number;
  colNo: number;
  type: 'seat' | 'desk';
  name?: string;
}) {
  return request<any>({
    url: '/room/seat/layout/add',
    method: 'post',
    data
  });
}

export function deleteSeat(id: number) {
  return request<any>({
    url: `/room/seat/${id}`,
    method: 'delete'
  });
}

export function removeDeskFromLayout(data: { roomId: number; rowNo: number; colNo: number }) {
  return request<any>({
    url: '/room/seat/layout/removeDesk',
    method: 'post',
    data
  });
}

export function removeSeatMark(data: { roomId: number; rowNo: number; colNo: number }) {
  return request<any>({
    url: '/room/seat/layout/removeSeat',
    method: 'post',
    data
  });
}

export function batchDeleteLayout(data: { roomId: number; positions: { rowNo: number; colNo: number }[] }) {
  return request<any>({
    url: '/room/seat/layout/batchDelete',
    method: 'post',
    data
  });
}

export function exportSeatQrZip(data: {
  roomId: number;
  baseUrl?: string;
  positions?: { rowNo: number; colNo: number }[];
}) {
  return request<any>({
    url: '/room/seat/exportQrZip',
    method: 'post',
    data,
    responseType: 'blob'
  });
}
