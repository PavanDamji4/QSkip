// Manager reports and analytics logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('MANAGER');
  if (!user) return;
  renderNavbar('MANAGER');

  const loadingEl = document.getElementById('reports-loading');
  const emptyEl = document.getElementById('reports-empty');
  const contentEl = document.getElementById('reports-content');
  const refreshBtn = document.getElementById('refresh-reports-btn');
  const dailyBodyEl = document.getElementById('daily-sales-body');
  const topItemsBodyEl = document.getElementById('top-items-body');
  const chartCanvas = document.getElementById('daily-sales-chart');

  let salesChart = null;

  function renderChart(dailySales) {
    if (typeof Chart === 'undefined' || !chartCanvas) return;

    const labels = dailySales.map((d) => d.label || d.date);
    const revenues = dailySales.map((d) => Number(d.revenue || 0));

    if (salesChart) {
      salesChart.destroy();
    }

    salesChart = new Chart(chartCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Revenue (₹)',
            data: revenues,
            backgroundColor: '#E89951',
            hoverBackgroundColor: '#ECB65F',
            borderColor: '#D4833A',
            borderWidth: 1,
            borderRadius: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: '#2B2B2B',
            titleColor: '#FAF8F5',
            bodyColor: '#FAF8F5',
            cornerRadius: 4,
            callbacks: {
              label(ctx) {
                return ` Revenue: ${formatINR(ctx.parsed.y)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            ticks: {
              color: '#6B665E',
              font: {
                family: 'Inter, sans-serif',
                size: 11,
              },
            },
          },
          y: {
            beginAtZero: true,
            grid: {
              color: '#E5E1DA',
            },
            ticks: {
              color: '#6B665E',
              font: {
                family: 'Inter, sans-serif',
                size: 11,
              },
              callback(value) {
                return formatINR(value);
              },
            },
          },
        },
      },
    });
  }

  function renderReports(data) {
    const dailySales = data?.dailySales || [];
    const topItems = data?.topItems || [];

    if (dailySales.length === 0 && topItems.length === 0) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    dailyBodyEl.innerHTML = dailySales
      .map(
        (row) => `
          <tr>
            <td class="font-medium text-ink whitespace-nowrap">${escapeHtml(row.label || row.date)}</td>
            <td>${Number(row.total_orders || 0)}</td>
            <td class="text-[#4F7731] font-medium">${Number(row.collected_orders || 0)}</td>
            <td class="text-[#A33B33]">${Number(row.cancelled_no_show || 0)}</td>
            <td class="text-right font-semibold text-ink whitespace-nowrap">${formatINR(row.revenue || 0)}</td>
          </tr>
        `
      )
      .join('');

    topItemsBodyEl.innerHTML = topItems
      .map(
        (item) => `
          <tr>
            <td class="font-medium text-ink">${escapeHtml(item.name)}</td>
            <td class="text-xs text-[#6B665E]">${escapeHtml(item.category)}</td>
            <td class="font-medium">${Number(item.units_sold || 0)}</td>
            <td class="text-right font-semibold text-ink whitespace-nowrap">${formatINR(item.revenue || 0)}</td>
          </tr>
        `
      )
      .join('');

    renderChart(dailySales);
  }

  async function loadReports() {
    try {
      const data = await api.getReports();
      loadingEl.classList.add('hidden');
      renderReports(data);
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Unable to load reports.', 'error');
    }
  }

  refreshBtn.addEventListener('click', loadReports);
  loadReports();
});
