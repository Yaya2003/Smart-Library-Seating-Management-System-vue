<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import { useEcharts } from '@/hooks/common/echarts';
import {
  getViolationCancelTrend,
  getCheckinRateByTimeSlot,
  getCheckinRateByRoom,
  getDeptClassStatistics,
  getAdvanceReservationLeadTimeDistribution,
  type ViolationCancelTrendItem,
  type CheckinConversionItem,
  type DeptClassStatisticsItem,
  type TrendPoint
} from '@/service/api/statistics';

// 日期范围选择
const dateRange = ref<[string, string]>([
  dayjs().subtract(6, 'day').format('YYYY-MM-DD'), // 默认近7天
  dayjs().format('YYYY-MM-DD')
]);

const violationLoading = ref(false);
const checkinTimeSlotLoading = ref(false);
const checkinRoomLoading = ref(false);
const deptClassLoading = ref(false);
const leadTimeLoading = ref(false);

const violationTrend = ref<ViolationCancelTrendItem[]>([]);
const checkinByTimeSlot = ref<CheckinConversionItem[]>([]);
const checkinByRoom = ref<CheckinConversionItem[]>([]);
const deptClassList = ref<DeptClassStatisticsItem[]>([]);
const leadTimeList = ref<TrendPoint[]>([]);

// 违约 / 取消明细弹窗
const violationDetailVisible = ref(false);
const violationTableData = computed(() => violationTrend.value);

// 违约 / 取消趋势折线图
const { domRef: violationChartRef, updateOptions: updateViolationChart } = useEcharts(() => ({
  tooltip: { trigger: 'axis' },
  legend: { data: ['违约', '取消', '违约率'], bottom: 0 },
  grid: { left: '3%', right: '4%', bottom: '12%', containLabel: true },
  xAxis: { type: 'category', data: [] as string[] },
  yAxis: [
    { type: 'value', name: '次数', minInterval: 1 },
    { type: 'value', name: '违约率(%)', min: 0, max: 100 }
  ],
  series: [
    { name: '违约', type: 'line', data: [] as number[] },
    { name: '取消', type: 'line', data: [] as number[] },
    { name: '违约率', type: 'line', yAxisIndex: 1, data: [] as number[] }
  ]
}));

// 提前预约时长分布饼图
const { domRef: leadTimeChartRef, updateOptions: updateLeadTimeChart } = useEcharts(() => ({
  tooltip: { trigger: 'item' },
  legend: { bottom: '1%', left: 'center' },
  series: [
    {
      name: '提前预约时长',
      type: 'pie',
      radius: ['45%', '70%'],
      label: { formatter: '{b}: {d}%' },
      data: [] as { name: string; value: number }[]
    }
  ]
}));

// 签到转化率（按时间段）柱状图
const { domRef: checkinSlotChartRef, updateOptions: updateCheckinSlotChart } = useEcharts(() => ({
  tooltip: { trigger: 'axis' },
  grid: { left: '3%', right: '4%', bottom: '12%', containLabel: true },
  xAxis: { type: 'category', data: [] as string[], axisLabel: { rotate: 30 } },
  yAxis: { type: 'value', name: '签到率(%)', min: 0, max: 100 },
  series: [
    {
      name: '签到率',
      type: 'bar',
      data: [] as number[],
      itemStyle: { color: '#52c41a' }
    }
  ]
}));

// 签到转化率（按阅览室 TOP10）柱状图
const { domRef: checkinRoomChartRef, updateOptions: updateCheckinRoomChart } = useEcharts(() => ({
  tooltip: { trigger: 'axis' },
  grid: { left: '3%', right: '4%', bottom: '18%', containLabel: true },
  xAxis: { type: 'category', data: [] as string[], axisLabel: { rotate: 45 } },
  yAxis: { type: 'value', name: '签到率(%)', min: 0, max: 100 },
  series: [
    {
      name: '签到率',
      type: 'bar',
      data: [] as number[],
      itemStyle: { color: '#1890ff' }
    }
  ]
}));

// 学院 / 班级排行分组柱状图
const { domRef: deptClassChartRef, updateOptions: updateDeptClassChart } = useEcharts(() => ({
  tooltip: {
    trigger: 'axis',
    axisPointer: {
      type: 'shadow'
    }
  },
  legend: {
    data: ['预约数', '违约次数', '违约率'],
    bottom: 0
  },
  grid: {
    left: '3%',
    right: '4%',
    bottom: '10%',
    containLabel: true
  },
  xAxis: {
    type: 'category',
    data: [] as string[],
    axisLabel: {
      rotate: 0,
      formatter: function(value: string) {
        // 简化显示：只显示班级名称或"全院"
        const parts = value.split('-');
        if (parts.length > 1) {
          const className = parts[1];
          return className === '全院' ? '全院' : (className || '');
        }
        return value;
      }
    }
  },
  yAxis: [
    {
      type: 'value',
      name: '预约数/违约次数',
      position: 'left',
      minInterval: 1
    },
    {
      type: 'value',
      name: '违约率(%)',
      position: 'right',
      min: 0,
      max: 100,
      axisLabel: {
        formatter: '{value}%'
      }
    }
  ],
  series: [
    {
      name: '预约数',
      type: 'bar',
      data: [] as any[],
      itemStyle: {
        color: '#1890ff'
      },
      barWidth: '30%',
      tooltip: {
        valueFormatter: (value: number) => `${value}`
      }
    },
    {
      name: '违约次数',
      type: 'bar',
      data: [] as any[],
      itemStyle: {
        color: '#f5222d'
      },
      barWidth: '30%',
      tooltip: {
        valueFormatter: (value: number) => `${value}`
      }
    },
    {
      name: '违约率',
      type: 'line',
      yAxisIndex: 1,
      data: [] as any[],
      itemStyle: {
        color: '#fa8c16'
      },
      smooth: true,
      lineStyle: {
        width: 2
      },
      symbol: 'circle',
      symbolSize: 6,
      tooltip: {
        valueFormatter: (value: number) => `${value.toFixed(1)}%`
      }
    }
  ]
}));

async function fetchViolation() {
  try {
    violationLoading.value = true;
    const [startDate, endDate] = dateRange.value;

    // 计算天数差（用于标题显示）
    const daysDiff = dayjs(endDate).diff(dayjs(startDate), 'day') + 1;

    // 根据接口需求传递参数，这里假设接口需要days参数
    const resp = await getViolationCancelTrend({
      startDate,
      endDate,
      days: daysDiff
    });

    const raw = (resp as any).data?.data ?? (resp as any).data ?? resp;
    const list = (Array.isArray(raw) ? raw : []) as ViolationCancelTrendItem[];
    violationTrend.value = list;
    updateViolationChart(opt => {
      opt.xAxis.data = list.map(i => i.date);
      opt.series[0].data = list.map(i => i.breachCount);
      opt.series[1].data = list.map(i => i.cancelCount);
      opt.series[2].data = list.map(i =>
        Number(((i.violationRate || 0) * 100).toFixed(1))
      );
      return opt;
    });
  } finally {
    violationLoading.value = false;
  }
}

async function fetchCheckin() {
  try {
    checkinTimeSlotLoading.value = true;
    checkinRoomLoading.value = true;
    const [startDate, endDate] = dateRange.value;

    const [respSlot, respRoom] = await Promise.all([
      getCheckinRateByTimeSlot({ startDate, endDate }),
      getCheckinRateByRoom({ startDate, endDate })
    ]);

    const rawSlot = (respSlot as any).data?.data ?? (respSlot as any).data ?? respSlot;
    const rawRoom = (respRoom as any).data?.data ?? (respRoom as any).data ?? respRoom;
    const slotList = (Array.isArray(rawSlot) ? rawSlot : []) as CheckinConversionItem[];
    const roomList = (Array.isArray(rawRoom) ? rawRoom : []) as CheckinConversionItem[];
    checkinByTimeSlot.value = slotList;
    checkinByRoom.value = roomList;

    // 时间段维度柱状图
    updateCheckinSlotChart(opt => {
      opt.xAxis.data = slotList.map(i => i.label);
      opt.series[0].data = slotList.map(i =>
        Number(((i.checkinRate || 0) * 100).toFixed(1))
      );
      return opt;
    });

    // 阅览室 TOP10 柱状图
    const topRoomList = roomList.slice(0, 10);
    updateCheckinRoomChart(opt => {
      opt.xAxis.data = topRoomList.map(i => i.label);
      opt.series[0].data = topRoomList.map(i =>
        Number(((i.checkinRate || 0) * 100).toFixed(1))
      );
      return opt;
    });
  } finally {
    checkinTimeSlotLoading.value = false;
    checkinRoomLoading.value = false;
  }
}

async function fetchDeptClass() {
  try {
    deptClassLoading.value = true;
    const [startDate, endDate] = dateRange.value;

    const resp = await getDeptClassStatistics({ startDate, endDate });
    const raw = (resp as any).data?.data ?? (resp as any).data ?? resp;
    const list = (Array.isArray(raw) ? raw : []) as DeptClassStatisticsItem[];
    deptClassList.value = list;

    // 按预约数排序
    const sortedList = list.sort((a, b) => b.reservationCount - a.reservationCount);

    // 准备图表数据 - 直接传递原始数据对象
    const xAxisData = sortedList.map(item =>
      `${item.department}-${item.className || '全院'}`
    );

    const reservationData = sortedList.map(item => ({
      value: item.reservationCount,
      itemData: item
    }));

    const breachData = sortedList.map(item => ({
      value: item.breachCount,
      itemData: item
    }));

    const violationRateData = sortedList.map(item => ({
      value: Number(((item.violationRate || 0) * 100).toFixed(1)),
      itemData: item
    }));

    // 更新图表
    updateDeptClassChart(opt => {
      // 配置tooltip
      opt.tooltip = {
        trigger: 'axis',
        axisPointer: {
          type: 'shadow'
        },
        formatter: function(params: any[]) {
          // 从第一个系列的数据中获取原始数据
          const firstSeriesParam = params.find(p => p.seriesName === '预约数');
          if (firstSeriesParam && firstSeriesParam.data && firstSeriesParam.data.itemData) {
            const rawData = firstSeriesParam.data.itemData;
            const { department, className, reservationCount, breachCount, violationRate } = rawData;
            const displayName = className ? `${department} - ${className}` : `${department} (全院)`;

            // 从参数中获取实际显示的数值
            const reservationValue = firstSeriesParam.value;
            const breachValue = params.find(p => p.seriesName === '违约次数')?.value || 0;
            const violationRateValue = params.find(p => p.seriesName === '违约率')?.value || 0;

            return `
              <div style="padding: 8px;">
                <div><strong>${displayName}</strong></div>
                <div style="margin-top: 4px;">预约数: <span style="color: #1890ff; font-weight: bold;">${reservationValue}</span></div>
                <div>违约次数: <span style="color: #f5222d; font-weight: bold;">${breachValue}</span></div>
                <div>违约率: <span style="color: #fa8c16; font-weight: bold;">${violationRateValue.toFixed(1)}%</span></div>
              </div>
            `;
          }

          // 备用方案
          const name = params[0].axisValue;
          const reservationValue = params[0].value;
          const breachValue = params[1]?.value || 0;
          const violationRateValue = params[2]?.value || 0;

          return `
            <div style="padding: 8px;">
              <div><strong>${name}</strong></div>
              <div style="margin-top: 4px;">预约数: <span style="color: #1890ff; font-weight: bold;">${reservationValue}</span></div>
              <div>违约次数: <span style="color: #f5222d; font-weight: bold;">${breachValue}</span></div>
              <div>违约率: <span style="color: #fa8c16; font-weight: bold;">${violationRateValue.toFixed(1)}%</span></div>
            </div>
          `;
        }
      };

      opt.xAxis.data = xAxisData;
      opt.series[0].data = reservationData;
      opt.series[1].data = breachData;
      opt.series[2].data = violationRateData;
      return opt;
    });
  } finally {
    deptClassLoading.value = false;
  }
}

async function fetchLeadTime() {
  try {
    leadTimeLoading.value = true;
    const [startDate, endDate] = dateRange.value;

    const resp = await getAdvanceReservationLeadTimeDistribution({
      startDate,
      endDate
    });
    const raw = (resp as any).data?.data ?? (resp as any).data ?? resp;
    const list = (Array.isArray(raw) ? raw : []) as TrendPoint[];
    leadTimeList.value = list;
    updateLeadTimeChart(opt => {
      opt.series[0].data = list.map(i => ({ name: i.label, value: i.value }));
      return opt;
    });
  } finally {
    leadTimeLoading.value = false;
  }
}

// 计算天数差
const getDaysDiff = computed(() => {
  const [start, end] = dateRange.value;
  return dayjs(end).diff(dayjs(start), 'day') + 1;
});

// 格式化日期显示
const getDateRangeText = computed(() => {
  const [start, end] = dateRange.value;
  const days = getDaysDiff.value;
  return `${start} 至 ${end}（共 ${days} 天）`;
});

function refreshAll() {
  fetchViolation();
  fetchCheckin();
  fetchDeptClass();
  fetchLeadTime();
}

function handleDateChange() {
  refreshAll();
}

// 快捷日期选择
function setQuickDateRange(days: number) {
  const end = dayjs().format('YYYY-MM-DD');
  const start = dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD');
  dateRange.value = [start, end];
  refreshAll();
}

onMounted(() => {
  refreshAll();
});
</script>

<template>
  <div class="space-y-16px">
    <ACard title="筛选条件" size="small">
      <div class="flex flex-col sm:flex-row sm:items-center gap-12px">
        <div class="flex items-center gap-8px">
          <span class="text-gray-500 text-sm whitespace-nowrap">统计日期：</span>
          <ARangePicker
            v-model:value="dateRange"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            @change="handleDateChange"
            :allow-clear="false"
            class="w-280px"
          />
          <span class="text-gray-500 text-sm whitespace-nowrap ml-8px">
            {{ getDateRangeText }}
          </span>
        </div>

      </div>
    </ACard>

    <ACard :title="`违约 / 取消趋势（${getDateRangeText}）`" size="small">
      <template #extra>
        <AButton type="primary" size="small" @click="violationDetailVisible = true">
          查看违约 / 取消明细
        </AButton>
      </template>
      <div class="h-320px">
        <div ref="violationChartRef" class="h-320px w-full" />
      </div>
    </ACard>

    <ACard :title="`签到转化率（按时间段）`" size="small">
      <div class="h-260px">
        <div ref="checkinSlotChartRef" class="h-260px w-full" />
      </div>
      <ATable
        :data-source="checkinByTimeSlot"
        :pagination="false"
        size="small"
        class="mt-4"
        :row-key="record => record.label"
      >
        <ATableColumn title="时间段" dataIndex="label" key="label" />
        <ATableColumn title="有效预约数" dataIndex="reservationCount" key="reservationCount" />
        <ATableColumn title="签到数" dataIndex="checkedInCount" key="checkedInCount" />
        <ATableColumn title="签到率" key="checkinRate">
          <template #default="{ record }">
            {{ ((record.checkinRate || 0) * 100).toFixed(1) }}%
          </template>
        </ATableColumn>
      </ATable>
    </ACard>

    <ARow :gutter="[16, 16]">
      <ACol :span="24" :md="12">
        <ACard
          :title="`签到转化率（按阅览室 TOP10）`"
          size="small"
        >
          <div class="h-260px">
            <div ref="checkinRoomChartRef" class="h-260px w-full" />
          </div>
          <ATable
            :data-source="checkinByRoom.slice(0, 10)"
            :pagination="false"
            size="small"
            class="mt-4"
            :row-key="record => record.label"
          >
            <ATableColumn title="阅览室" dataIndex="label" key="label" />
            <ATableColumn title="有效预约数" dataIndex="reservationCount" key="reservationCount" />
            <ATableColumn title="签到数" dataIndex="checkedInCount" key="checkedInCount" />
            <ATableColumn title="签到率" key="checkinRate">
              <template #default="{ record }">
                {{ ((record.checkinRate || 0) * 100).toFixed(1) }}%
              </template>
            </ATableColumn>
          </ATable>
        </ACard>
      </ACol>

      <ACol :span="24" :md="12">
        <ACard :title="`预约提前时长分布`" size="small">
          <div class="h-260px">
            <div ref="leadTimeChartRef" class="h-260px w-full" />
          </div>
          <ATable
            :data-source="leadTimeList"
            :pagination="false"
            size="small"
            class="mt-4"
            :row-key="record => record.label"
          >
            <ATableColumn title="提前时长" dataIndex="label" key="label" />
            <ATableColumn title="预约次数" dataIndex="value" key="value" />
          </ATable>
        </ACard>
      </ACol>
    </ARow>

    <ACard :title="`学院 / 班级预约排行`" size="small">
      <div class="h-320px">
        <div ref="deptClassChartRef" class="h-320px w-full" />
      </div>
      <ATable
        v-if="deptClassList.length > 0"
        :data-source="deptClassList"
        :pagination="false"
        size="small"
        class="mt-4"
        :row-key="record => `${record.department}-${record.className || '全院'}`"
      >
        <ATableColumn title="学院" dataIndex="department" key="department" />
        <ATableColumn title="班级" dataIndex="className" key="className">
          <template #default="{ record }">
            {{ record.className || '全院' }}
          </template>
        </ATableColumn>
        <ATableColumn title="预约数" dataIndex="reservationCount" key="reservationCount" />
        <ATableColumn title="违约次数" dataIndex="breachCount" key="breachCount" />
        <ATableColumn title="违约率" key="violationRate">
          <template #default="{ record }">
            {{ ((record.violationRate || 0) * 100).toFixed(1) }}%
          </template>
        </ATableColumn>
      </ATable>
      <div v-else class="text-center py-8 text-gray-400">
        暂无数据
      </div>
    </ACard>

    <!-- 违约 / 取消明细弹窗 -->
    <AModal
      v-model:open="violationDetailVisible"
      :title="`违约 / 取消明细（${getDateRangeText}）`"
      width="760px"
      :footer="null"
    >
      <ATable
        :data-source="violationTableData"
        :pagination="{ pageSize: 15 }"
        size="small"
        :row-key="record => record.date"
      >
        <ATableColumn title="日期" dataIndex="date" key="date" />
        <ATableColumn title="违约次数" dataIndex="breachCount" key="breachCount" />
        <ATableColumn title="取消次数" dataIndex="cancelCount" key="cancelCount" />
        <ATableColumn title="违约率" key="violationRate">
          <template #default="{ record }">
            {{ ((record.violationRate || 0) * 100).toFixed(1) }}%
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
