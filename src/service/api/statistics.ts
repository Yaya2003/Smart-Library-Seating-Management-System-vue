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

export interface RoomUsageRankItem {
  roomId: number;
  roomName: string;
  reservationCount: number;
  checkedInCount: number;
  seatCount: number;
  occupancyRate: number;
}

export interface RoomTimeSlotHeatItem {
  roomId: number;
  roomName: string;
  timeSlot: string;
  reservationCount: number;
  checkedInCount: number;
  utilizationRate: number;
}

export interface ViolationCancelTrendItem {
  date: string;
  breachCount: number;
  cancelCount: number;
  violationRate: number;
}

export interface CheckinConversionItem {
  label: string;
  reservationCount: number;
  checkedInCount: number;
  checkinRate: number;
}

export interface DeptClassStatisticsItem {
  department?: string;
  className?: string;
  reservationCount: number;
  breachCount: number;
  violationRate: number;
}

export interface SeatUsageItem {
  seatId: number;
  seatName: string;
  roomId?: number;
  roomName?: string;
  reservationCount: number;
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

export function getRoomUsageRank(params: { startDate?: string; endDate?: string }) {
  return request<RoomUsageRankItem[]>({
    url: '/statistics-service/api/statistics/room-usage-rank',
    method: 'get',
    params
  });
}

export function getRoomTimeSlotHeat(params: { startDate?: string; endDate?: string }) {
  return request<RoomTimeSlotHeatItem[]>({
    url: '/statistics-service/api/statistics/room-time-slot-heat',
    method: 'get',
    params
  });
}

export function getViolationCancelTrend(params: { days: number }) {
  return request<ViolationCancelTrendItem[]>({
    url: '/statistics-service/api/statistics/violation-cancel-trend',
    method: 'get',
    params
  });
}

export function getCheckinRateByTimeSlot(params: { startDate?: string; endDate?: string }) {
  return request<CheckinConversionItem[]>({
    url: '/statistics-service/api/statistics/checkin-rate/time-slot',
    method: 'get',
    params
  });
}

export function getCheckinRateByRoom(params: { startDate?: string; endDate?: string }) {
  return request<CheckinConversionItem[]>({
    url: '/statistics-service/api/statistics/checkin-rate/room',
    method: 'get',
    params
  });
}

export function getDeptClassStatistics(params: { startDate?: string; endDate?: string }) {
  return request<DeptClassStatisticsItem[]>({
    url: '/statistics-service/api/statistics/dept-class-statistics',
    method: 'get',
    params
  });
}

export function getSeatUsage(params: { startDate?: string; endDate?: string; topN?: number }) {
  return request<SeatUsageItem[]>({
    url: '/statistics-service/api/statistics/seat-usage',
    method: 'get',
    params
  });
}

export function getAdvanceReservationLeadTimeDistribution(params: { startDate?: string; endDate?: string }) {
  return request<TrendPoint[]>({
    url: '/statistics-service/api/statistics/advance-reservation-lead-time',
    method: 'get',
    params
  });
}
