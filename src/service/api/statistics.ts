import { request } from '../request';

export interface OverviewStatistics {
  todayReservationCount: number;
  todayCheckedInCount: number;
  currentInSeatCount: number;
  todayViolationCount: number;
}

export interface TrendPoint {
  label: string;
  value: number;
}

export function getOverviewStatistics() {
  return request<OverviewStatistics>({
    url: '/statistics-service/api/statistics/overview',
    method: 'get'
  });
}

export function getReservationTrend(params: { date: string }) {
  return request<TrendPoint[]>({
    url: '/statistics-service/api/statistics/reservation-trend',
    method: 'get',
    params
  });
}

export function getTimeSlotDistribution() {
  return request<TrendPoint[]>({
    url: '/statistics-service/api/statistics/time-slot-distribution',
    method: 'get'
  });
}

