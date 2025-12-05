import { request } from '../request';

export function saveReservation(reservation: any) {
  return request<any>({
    url: '/reservation/saveReservation',
    method: 'post',
    data: reservation
  });
}

export function deleteReservation(reservation: any) {
  return request<any>({
    url: '/reservation/deleteReservation',
    method: 'delete',
    data: reservation
  });
}

export function getReservationList() {
  return request<any>({
    url: '/reservation/getReservationList',
    method: 'get'
  });
}

export function getReservationDetail(id: number) {
  return request<any>({
    url: `/reservation/${id}`,
    method: 'get'
  });
}

export function getActiveReservationCount() {
  return request<any>({
    url: '/reservation/activeCount',
    method: 'get'
  });
}

export function checkinReservation(data: { reservationId: number; seatId: number; qrToken: string }) {
  return request<any>({
    url: '/reservation/checkin',
    method: 'post',
    data
  });
}

export function scanCheckin(data: { seatId: number; qrToken: string }) {
  return request<any>({
    url: '/reservation/scanCheckin',
    method: 'post',
    data
  });
}

export function getViolationCount() {
  return request<any>({
    url: '/reservation/violationCount',
    method: 'get'
  });
}

export function adminListReservations(params?: any) {
  return request<any>({
    url: '/reservation/admin/list',
    method: 'post',
    data: params
  });
}

export function adminSaveReservation(data: any) {
  return request<any>({
    url: '/reservation/admin/save',
    method: 'post',
    data
  });
}

export function adminDeleteReservation(id: number) {
  return request<any>({
    url: `/reservation/admin/delete/${id}`,
    method: 'delete'
  });
}

export function adminBatchDeleteReservation(data: { ids: number[] }) {
  return request<any>({
    url: '/reservation/admin/batchDelete',
    method: 'post',
    data
  });
}

export function cancelReservationByUser(reservationId: number) {
  return request<any>({
    url: `/reservation/user/cancel/${reservationId}`,
    method: 'delete'
  });
}

export function batchUpdateReservationStatus(data: { ids: number[]; status: string }) {
  return request<any>({
    url: '/reservation/batch/status',
    method: 'post',
    data
  });
}

export function batchSaveReservationAdmin(data: {
  reservations: { seatId: number; date: string; timeSlot: string }[];
}) {
  return request<any>({
    url: '/reservation/admin/batchSave',
    method: 'post',
    data
  });
}
