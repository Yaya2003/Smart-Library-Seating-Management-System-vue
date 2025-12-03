<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import utcPlugin from 'dayjs/plugin/utc';
import timezonePlugin from 'dayjs/plugin/timezone';
import { getReservationList } from '@/service/api/reservation';

dayjs.extend(utcPlugin);
dayjs.extend(timezonePlugin);

defineOptions({
  name: 'ProjectNews'
});

interface NewsItem {
  content: string;
  // time: string;
}

interface Reservation {
  floor: number;
  roomName: string;
  row: number;
  column: number;
  seatName?: string;
  date: string;
  time?: string;
  timeSlot?: string;
  status?: string;
  createAt: Date;
  updateAt: Date;
}

const reservations = ref<Reservation[]>([]);

const timeSlotLabel = (slot?: string) => {
  const map: Record<string, string> = {
    MORNING: '上午 08:00-12:00',
    AFTERNOON: '下午 12:30-17:30',
    EVENING: '晚上 18:00-22:00'
  };
  if (!slot) return '';
  return map[slot] || slot;
};

const statusLabel = (status?: string) => {
  const map: Record<string, string> = {
    PENDING: '待签到',
    CHECKED_IN: '已签到',
    RELEASED: '已释放',
    BREACH: '违约',
    CANCELLED: '已取消'
  };
  return map[status || ''] || status || '';
};

const newses = computed<NewsItem[]>(() =>
  reservations.value
    .filter(r => r.status !== 'CANCELLED' && r.status !== 'RELEASED' && r.status !== 'BREACH')
    .map(reservation => {
      const seatText =
        reservation.seatName ||
        (reservation.row != null && reservation.column != null
          ? `第${reservation.row}排第${reservation.column}列`
          : '');
      const slotText = timeSlotLabel(reservation.timeSlot || reservation.time);
      const statusText = statusLabel(reservation.status);
      return {
        content: `您预约了 ${reservation.date}${slotText ? ` ${slotText}` : ''} ${reservation.floor}楼${reservation.roomName}${seatText ? ` ${seatText}` : ''}（${statusText}）`,
        time: dayjs(reservation.createAt).tz('Asia/Shanghai').format('YYYY-MM-DD HH:mm:ss')
      };
    })
);

onMounted(async () => {
  const response = await getReservationList();
  reservations.value = response.data;
});
</script>

<template>
  <ACard title="我的预约" :bordered="false" size="small" class="card-wrapper">
    <template #extra>
      <router-link to="/my-reservation" class="text-primary">更多信息</router-link>
    </template>
    <AList :data-source="newses">
      <template #renderItem="{ item }">
        <AListItem>
          <AListItemMeta :title="item.content" :description="item.time">
            <template #avatar>
              <SoybeanAvatar class="size-48px!" />
            </template>
          </AListItemMeta>
        </AListItem>
      </template>
    </AList>
  </ACard>
</template>

<style scoped></style>
