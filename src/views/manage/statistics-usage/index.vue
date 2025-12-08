<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import { useEcharts } from '@/hooks/common/echarts';
import {
  getRoomUsageRank,
  getRoomTimeSlotHeat,
  type RoomUsageRankItem,
  type RoomTimeSlotHeatItem
} from '@/service/api/statistics';

const dateRange = ref<[string, string]>([
  dayjs().subtract(6, 'day').format('YYYY-MM-DD'),
  dayjs().format('YYYY-MM-DD')
]);

const loadingUsage = ref(false);
const loadingHeat = ref(false);
const roomUsageList = ref<RoomUsageRankItem[]>([]);
const heatList = ref<RoomTimeSlotHeatItem[]>([]);

// 弹窗控制
const usageDetailVisible = ref(false);
const heatDetailVisible = ref(false);

// 阅览室利用率排行图表
const { domRef: usageChartRef, updateOptions: updateUsageChart } = useEcharts(() => ({
  tooltip: { trigger: 'axis' },
  grid: { left: '3%', right: '4%', bottom: '8%', containLabel: true },
  xAxis: { type: 'category', data: [] as string[], axisLabel: { rotate: 30 } },
  yAxis: { type: 'value', name: '占用率(%)', min: 0, max: 100 },
  series: [
    {
      name: '占用率',
      type: 'bar',
      data: [] as number[],
      itemStyle: { color: '#1890ff' }
    }
  ]
}));

// 阅览室 × 时间段利用情况热力图
const { domRef: heatChartRef, updateOptions: updateHeatChart } = useEcharts(() => ({
  tooltip: {
    position: 'top',
    formatter(params: any) {
      const v = params.data?.[2] ?? 0;
      return `${params.marker}${params.name}<br/>利用率：${v.toFixed(1)}%`;
    }
  },
  grid: { left: '5%', right: '5%', bottom: '18%', top: '5%', containLabel: true },
  xAxis: {
    type: 'category',
    data: [] as string[],
    axisLabel: { rotate: 45 }
  },
  yAxis: {
    type: 'category',
    data: ['上午', '下午', '晚上']
  },
  visualMap: {
    min: 0,
    max: 100,
    calculable: true,
    orient: 'horizontal',
    left: 'center',
    bottom: 0
  },
  series: [
    {
      name: '利用率',
      type: 'heatmap',
      data: [] as [number, number, number][],
      label: { show: false },
      emphasis: {
        itemStyle: {
          shadowBlur: 10,
          shadowColor: 'rgba(0, 0, 0, 0.4)'
        }
      }
    }
  ]
}));

async function fetchRoomUsage() {
  try {
    loadingUsage.value = true;
    const [startDate, endDate] = dateRange.value;
    const resp = await getRoomUsageRank({ startDate, endDate });
    const raw = (resp as any).data?.data ?? (resp as any).data ?? resp;
    const list = (Array.isArray(raw) ? raw : []) as RoomUsageRankItem[];
    roomUsageList.value = list;
    updateUsageChart(opt => {
      opt.xAxis.data = list.map(i => i.roomName);
      opt.series[0].data = list.map(i =>
        Number(((i.occupancyRate || 0) * 100).toFixed(1))
      );
      return opt;
    });
  } finally {
    loadingUsage.value = false;
  }
}

async function fetchRoomHeat() {
  try {
    loadingHeat.value = true;
    const [startDate, endDate] = dateRange.value;
    const resp = await getRoomTimeSlotHeat({ startDate, endDate });
    const raw = (resp as any).data?.data ?? (resp as any).data ?? resp;
    const list = (Array.isArray(raw) ? raw : []) as RoomTimeSlotHeatItem[];
    heatList.value = list;

    // 构建热力图数据
    const roomNames = Array.from(new Set(list.map(i => i.roomName)));
    const timeSlots = ['MORNING', 'AFTERNOON', 'EVENING'] as const;

    const roomIndexMap = new Map<string, number>();
    roomNames.forEach((name, idx) => roomIndexMap.set(name, idx));

    const slotIndexMap = new Map<string, number>([
      ['MORNING', 0],
      ['AFTERNOON', 1],
      ['EVENING', 2]
    ]);

    const heatData: [number, number, number][] = [];
    list.forEach(item => {
      const x = roomIndexMap.get(item.roomName);
      const y = slotIndexMap.get(item.timeSlot as string);
      if (x != null && y != null) {
        const rate = Number(((item.utilizationRate || 0) * 100).toFixed(1));
        heatData.push([x, y, rate]);
      }
    });

    updateHeatChart(opt => {
      opt.xAxis.data = roomNames;
      opt.series[0].data = heatData;
      // 根据数据动态调整最大值，避免颜色分布过于集中
      const maxRate = heatData.length ? Math.max(...heatData.map(d => d[2])) : 100;
      if (opt.visualMap) {
        opt.visualMap.max = Math.max(50, Math.ceil(maxRate));
      }
      return opt;
    });
  } finally {
    loadingHeat.value = false;
  }
}

function refresh() {
  fetchRoomUsage();
  fetchRoomHeat();
}

onMounted(() => {
  refresh();
});
</script>

<template>
  <div class="space-y-16px">
    <ACard title="筛选条件" size="small">
      <ARow :gutter="[16, 8]" align="middle">
        <ACol :span="24" :md="12">
          <ASpace>
            <span class="text-gray-500 text-sm">统计日期：</span>
            <ARangePicker
              v-model:value="dateRange"
              value-format="YYYY-MM-DD"
              @change="refresh"
            />
          </ASpace>
        </ACol>
      </ARow>
    </ACard>

    <ARow :gutter="[16, 16]">
      <ACol :span="24">
        <ACard title="阅览室利用率排行" size="small">
          <div class="h-320px">
            <div ref="usageChartRef" class="h-320px w-full" />
          </div>
          <div class="flex justify-between items-center mt-2">
            <span class="text-gray-500 text-sm">
              展示选定时间范围内各阅览室的平均占用率（已签到座位数 ÷ 座位总数）。
            </span>
            <AButton type="link" size="small" @click="usageDetailVisible = true">
              查看明细表格
            </AButton>
          </div>
        </ACard>
      </ACol>
    </ARow>

    <ARow :gutter="[16, 16]">
      <ACol :span="24">
        <ACard
          title="阅览室 × 时间段利用情况"
          size="small"
        >
          <div class="h-320px">
            <div ref="heatChartRef" class="h-320px w-full" />
          </div>
          <div class="flex justify-between items-center mt-2">
            <span class="text-gray-500 text-sm">
              颜色越深表示该阅览室在对应时间段的利用率越高，鼠标悬停可查看具体数值。
            </span>
            <AButton type="link" size="small" @click="heatDetailVisible = true">
              查看明细表格
            </AButton>
          </div>
        </ACard>
      </ACol>
    </ARow>

    <!-- 阅览室利用率排行明细弹窗 -->
    <AModal
      v-model:open="usageDetailVisible"
      title="阅览室利用率明细"
      width="860px"
      :footer="null"
    >
      <ATable
        :data-source="roomUsageList"
        :pagination="{ pageSize: 10 }"
        size="small"
        :row-key="record => record.roomId"
      >
        <ATableColumn title="阅览室" dataIndex="roomName" key="roomName" />
        <ATableColumn title="预约数" dataIndex="reservationCount" key="reservationCount" />
        <ATableColumn title="签到数" dataIndex="checkedInCount" key="checkedInCount" />
        <ATableColumn title="座位数" dataIndex="seatCount" key="seatCount" />
        <ATableColumn title="占用率" key="occupancyRate">
          <template #default="{ record }">
            {{ ((record.occupancyRate || 0) * 100).toFixed(1) }}%
          </template>
        </ATableColumn>
      </ATable>
    </AModal>

    <!-- 阅览室 × 时间段利用情况明细弹窗 -->
    <AModal
      v-model:open="heatDetailVisible"
      title="阅览室 × 时间段利用情况明细"
      width="860px"
      :footer="null"
    >
      <ATable
        :data-source="heatList"
        :pagination="{ pageSize: 10 }"
        size="small"
        :row-key="record => `${record.roomId}-${record.timeSlot}`"
      >
        <ATableColumn title="阅览室" dataIndex="roomName" key="roomName" />
        <ATableColumn title="时间段" key="timeSlot">
          <template #default="{ record }">
            <span>
              {{
                record.timeSlot === 'MORNING'
                  ? '上午'
                  : record.timeSlot === 'AFTERNOON'
                    ? '下午'
                    : record.timeSlot === 'EVENING'
                      ? '晚上'
                      : record.timeSlot
              }}
            </span>
          </template>
        </ATableColumn>
        <ATableColumn title="预约数" dataIndex="reservationCount" key="reservationCount" />
        <ATableColumn title="签到数" dataIndex="checkedInCount" key="checkedInCount" />
        <ATableColumn title="利用率" key="utilizationRate">
          <template #default="{ record }">
            {{ ((record.utilizationRate || 0) * 100).toFixed(1) }}%
          </template>
        </ATableColumn>
      </ATable>
    </AModal>

  </div>
</template>

<style scoped>
.space-y-16px > * + * {
  margin-top: 16px;
}
</style>
