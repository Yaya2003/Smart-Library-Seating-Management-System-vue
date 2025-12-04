<script setup lang="ts">
import { onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import { useEcharts } from '@/hooks/common/echarts';
import {
  getOverviewStatistics,
  getReservationTrend,
  getTimeSlotDistribution,
  type OverviewStatistics
} from '@/service/api/statistics';

// 概览数据
const overview = ref<OverviewStatistics | null>(null);

// ==== 单独的 loading 状态，避免对象嵌套响应式问题 ====
const overviewLoading = ref(false);
const trendLoading = ref(false);
const timeSlotLoading = ref(false);

// 预约趋势图表
const { domRef: lineDomRef, updateOptions: updateLineOptions } = useEcharts(() => ({
  tooltip: {
    trigger: 'axis',
    formatter: '{b}: {c} 次'
  },
  grid: {
    left: '3%',
    right: '4%',
    bottom: '3%',
    top: '10%',
    containLabel: true
  },
  xAxis: {
    type: 'category',
    data: [] as string[],
    axisLabel: {
      rotate: 45
    }
  },
  yAxis: {
    type: 'value',
    name: '预约次数',
    minInterval: 1
  },
  series: [
    {
      name: '预约趋势',
      type: 'line',
      smooth: true,
      data: [] as number[],
      itemStyle: {
        color: '#1890ff'
      },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            {
              offset: 0,
              color: 'rgba(24, 144, 255, 0.6)'
            },
            {
              offset: 1,
              color: 'rgba(24, 144, 255, 0.1)'
            }
          ]
        }
      }
    }
  ]
}));

// 时间段分布图表
const { domRef: pieDomRef, updateOptions: updatePieOptions } = useEcharts(() => ({
  tooltip: {
    trigger: 'item',
    formatter: '{a}<br/>{b}: {c} ({d}%)'
  },
  legend: {
    bottom: '1%',
    left: 'center',
    itemWidth: 12,
    itemHeight: 12
  },
  series: [
    {
      name: '时间段分布',
      type: 'pie',
      radius: ['45%', '75%'],
      avoidLabelOverlap: false,
      itemStyle: {
        borderRadius: 8,
        borderColor: '#fff',
        borderWidth: 2
      },
      label: {
        show: true,
        position: 'inside',
        formatter: '{d}%',
        color: '#fff'
      },
      emphasis: {
        label: {
          show: true,
          fontSize: 16,
          fontWeight: 'bold'
        }
      },
      labelLine: {
        show: false
      },
      data: [] as { name: string; value: number }[]
    }
  ]
}));

function unwrapResponse(resp: any) {
  if (!resp) return null;

  // 优先取 resp.response.data.data（真实结构）
  if (resp.response?.data?.data) {
    return resp.response.data.data;
  }

  // 其次取 resp.data.data
  if (resp.data?.data) {
    return resp.data.data;
  }

  // 再考虑 resp.data 本身
  if (resp.data) {
    return resp.data;
  }

  // 最后考虑 resp 自身就是数组或对象
  return resp;
}


// 获取概览数据
async function fetchOverview() {
  try {
    overviewLoading.value = true;

    const resp = await getOverviewStatistics();
    const data = unwrapResponse(resp);

    if (data) {
      overview.value = data as OverviewStatistics;
    } else {
      console.error("概览数据格式错误:", resp);
      overview.value = {
        todayReservationCount: 0,
        todayCheckedInCount: 0,
        currentInSeatCount: 0,
        todayViolationCount: 0
      };
    }
  } catch (error) {
    console.error("获取概览数据失败:", error);
  } finally {
    overviewLoading.value = false;
  }
}

// 获取预约趋势数据（今日各时间段预约次数分布）
async function fetchTrend() {
  try {
    trendLoading.value = true;
    const today = dayjs().format('YYYY-MM-DD');
    const response = await getReservationTrend({ date: today });

    let dataList = unwrapResponse(response) as any[] | null;

    if (!Array.isArray(dataList)) {
      console.warn('预约趋势数据格式异常:', response);
      dataList = [];
    }

    console.log('预约趋势数据:', dataList);

    // 如果数据为空，使用默认时间点
    if (dataList.length === 0) {
      const defaultTimes = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'];
      updateLineOptions(opts => {
        opts.xAxis.data = defaultTimes;
        opts.series[0].data = new Array(defaultTimes.length).fill(0);
        return opts;
      });
      return;
    }

    // 预期格式：[{ label, value }]
    updateLineOptions(opts => {
      opts.xAxis.data = dataList!.map(item => item.label || '');
      opts.series[0].data = dataList!.map(item => item.value ?? 0);
      return opts;
    });
  } catch (error) {
    console.error('获取预约趋势数据失败:', error);
    // 出错时也给个空图，避免一直空白
    updateLineOptions(opts => {
      opts.xAxis.data = [];
      opts.series[0].data = [];
      return opts;
    });
  } finally {
    trendLoading.value = false;
  }
}

// 获取时间段分布数据（各时间段预约占比）
async function fetchTimeSlotDistribution() {
  try {
    timeSlotLoading.value = true;
    const response = await getTimeSlotDistribution();
    let dataList = unwrapResponse(response) as any[] | null;

    if (!Array.isArray(dataList)) {
      console.warn('时间段分布数据格式异常:', response);
      dataList = [];
    }

    console.log('时间段分布数据:', dataList);

    // 定义时间段颜色
    const colors: Record<string, string> = {
      '上午': '#1890ff',
      '下午': '#52c41a',
      '晚上': '#722ed1'
    };

    updatePieOptions(opts => {
      opts.series[0].data = dataList!.map(item => ({
        name: item.label || '',
        value: item.value ?? 0,
        itemStyle: {
          color: colors[item.label] || '#1890ff'
        }
      }));
      return opts;
    });
  } catch (error) {
    console.error('获取时间段分布数据失败:', error);
    updatePieOptions(opts => {
      opts.series[0].data = [];
      return opts;
    });
  } finally {
    timeSlotLoading.value = false;
  }
}

// 刷新所有数据
function refreshAll() {
  fetchOverview();
  fetchTrend();
  fetchTimeSlotDistribution();
}

onMounted(() => {
  fetchOverview();
  fetchTrend();
  fetchTimeSlotDistribution();
});
</script>

<template>
  <div class="space-y-16px">
    <!-- 操作栏 -->


    <!-- 统计卡片 -->
    <ARow :gutter="[16, 16]">
      <ACol :span="24" :md="6">
        <ACard
          title="今日预约"
          :loading="overviewLoading"
          size="small"
        >
          <div class="flex items-center justify-between">
            <div>
              <div class="text-24px font-semibold text-primary">
                {{ overview?.todayReservationCount ?? 0 }}
              </div>
              <div class="text-gray-500 text-sm mt-2">
                今日总预约次数
              </div>
            </div>
            <div class="text-32px text-primary opacity-80">
              📅
            </div>
          </div>
        </ACard>
      </ACol>

      <ACol :span="24" :md="6">
        <ACard
          title="今日已入座"
          :loading="overviewLoading"
          size="small"
        >
          <div class="flex items-center justify-between">
            <div>
              <div class="text-24px font-semibold text-success">
                {{ overview?.todayCheckedInCount ?? 0 }}
              </div>
              <div class="text-gray-500 text-sm mt-2">
                已完成签到入座
              </div>
            </div>
            <div class="text-32px text-success opacity-80">
              ✅
            </div>
          </div>
        </ACard>
      </ACol>

      <ACol :span="24" :md="6">
        <ACard
          title="当前在座人数"
          :loading="overviewLoading"
          size="small"
        >
          <div class="flex items-center justify-between">
            <div>
              <div class="text-24px font-semibold text-warning">
                {{ overview?.currentInSeatCount ?? 0 }}
              </div>
              <div class="text-gray-500 text-sm mt-2">
                当前正在使用座位
              </div>
            </div>
            <div class="text-32px text-warning opacity-80">
              👤
            </div>
          </div>
        </ACard>
      </ACol>

      <ACol :span="24" :md="6">
        <ACard
          title="今日违约次数"
          :loading="overviewLoading"
          size="small"
        >
          <div class="flex items-center justify-between">
            <div>
              <div
                class="text-24px font-semibold"
                :class="overview?.todayViolationCount ? 'text-error' : 'text-gray-500'"
              >
                {{ overview?.todayViolationCount ?? 0 }}
              </div>
              <div class="text-gray-500 text-sm mt-2">
                今日违约总次数
              </div>
            </div>
            <div class="text-32px text-error opacity-80">
              ⚠️
            </div>
          </div>
        </ACard>
      </ACol>
    </ARow>

    <!-- 图表区域 -->
    <ARow :gutter="[16, 16]">
      <ACol :span="24" :md="14">
        <ACard title="预约趋势" size="small">
          <template #extra>
        <span class="text-gray-500 text-sm">
          更新时间: {{ dayjs().format('HH:mm:ss') }}
        </span>
          </template>

          <div class="relative h-320px">
            <!-- 折线图 DOM -->
            <div ref="lineDomRef" class="h-320px w-full"></div>

            <!-- 自定义 Loading -->
            <div
              v-if="trendLoading"
              class="absolute inset-0 flex items-center justify-center bg-white/70 z-50"
            >
              <ASpin />
            </div>
          </div>

          <div class="text-gray-500 text-sm mt-2 text-center">
            显示今日各时间段的预约次数分布
          </div>
        </ACard>
      </ACol>

      <ACol :span="24" :md="10">
        <ACard title="时间段占比" size="small">
          <template #extra>
        <span class="text-gray-500 text-sm">
          统计分布
        </span>
          </template>

          <div class="relative h-320px">
            <!-- 饼图 DOM -->
            <div ref="pieDomRef" class="h-320px w-full"></div>

            <!-- 自定义 Loading -->
            <div
              v-if="timeSlotLoading"
              class="absolute inset-0 flex items-center justify-center bg-white/70 z-50"
            >
              <ASpin />
            </div>
          </div>

          <div class="text-gray-500 text-sm mt-2 text-center">
            显示各时间段的预约占比情况
          </div>
        </ACard>
      </ACol>

    </ARow>
  </div>
</template>

<style scoped>
:deep(.ant-card-head) {
  border-bottom: none !important;
}

:deep(.ant-card-body) {
  padding-top: 12px !important;
}

/* 定义颜色类 */
.text-primary {
  color: #1890ff;
}

.text-success {
  color: #52c41a;
}

.text-warning {
  color: #faad14;
}

.text-error {
  color: #ff4d4f;
}

.text-gray-500 {
  color: #666;
}

.space-y-16px > * + * {
  margin-top: 16px;
}

.flex {
  display: flex;
}

.items-center {
  align-items: center;
}

.justify-between {
  justify-content: space-between;
}

.justify-end {
  justify-content: flex-end;
}

.text-24px {
  font-size: 24px;
}

.text-32px {
  font-size: 32px;
}

.font-semibold {
  font-weight: 600;
}

.opacity-80 {
  opacity: 0.8;
}

.text-sm {
  font-size: 14px;
}

.mt-2 {
  margin-top: 8px;
}

.mb-4 {
  margin-bottom: 16px;
}

.text-center {
  text-align: center;
}

.h-320px {
  height: 320px;
}
</style>
