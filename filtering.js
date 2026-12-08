(function () {
    const filters = { country: '', employees: '', revenue: '', founded: '', activity: '' };
    const employeeRanges = [
        { value: '1-10', label: '1–10 employees', min: 1, max: 10 },
        { value: '11-50', label: '11–50 employees', min: 11, max: 50 },
        { value: '51-200', label: '51–200 employees', min: 51, max: 200 },
        { value: '201-500', label: '201–500 employees', min: 201, max: 500 },
        { value: '501-1000', label: '501–1,000 employees', min: 501, max: 1000 },
        { value: '1001+', label: '1,001+ employees', min: 1001, max: Infinity }
    ];

    function normalize(value) {
        return String(value || '').trim().toLowerCase();
    }

    function employeeCount(value) {
        const parsed = Number(String(value || '').replace(/[^\d.]/g, ''));
        return Number.isFinite(parsed) ? parsed : null;
    }

    function escapeHTML(value) {
        return String(value ?? '').replace(/[&<>"']/g, char => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    function selectedMatch(company, key) {
        const selected = filters[key];
        if (!selected) return true;
        if (key === 'country' || key === 'activity') return normalize(company[key]) === normalize(selected);
        if (key === 'revenue') return normalize(company.revenueRange) === normalize(selected);
        if (key === 'employees') {
            const count = employeeCount(company.employees);
            const range = employeeRanges.find(item => item.value === selected);
            return count !== null && range && count >= range.min && count <= range.max;
        }
        if (key === 'founded') {
            const year = Number(company.founded);
            const [start, end] = selected.split('-').map(Number);
            return year > 0 && year >= start && year <= end;
        }
        return true;
    }

    function matchesFilters(company) {
        return Object.keys(filters).every(key => selectedMatch(company, key));
    }

    function matchesSearch(company, query) {
        if (!query) return true;
        const needle = normalize(query);
        return [company.name, company.city, company.country, company.activity]
            .some(value => normalize(value).includes(needle));
    }

    function renderSearch(query) {
        const dropdown = document.getElementById('searchDropdown');
        const matchingIndices = [];

        markerData.forEach((company, index) => {
            if (matchesFilters(company) && matchesSearch(company, query)) matchingIndices.push(index);
        });

        markers.forEach((marker, index) => {
            const company = markerData[index];
            const visible = Boolean(company && matchesFilters(company) && matchesSearch(company, query));
            if (visible && !map.hasLayer(marker)) marker.addTo(map);
            else if (!visible && map.hasLayer(marker)) {
                if (activeMarker === marker) {
                    marker.closePopup();
                    activeMarker = null;
                }
                map.removeLayer(marker);
            }
        });

        updateCompanyCount(matchingIndices.length);
        if (!dropdown) return;
        if (!query.trim()) {
            dropdown.classList.remove('visible');
            dropdown.innerHTML = '';
            return;
        }

        const shown = matchingIndices.slice(0, 5);
        dropdown.innerHTML = shown.length ? shown.map(index => {
            const company = markerData[index];
            const logo = isImageUrl(company.logo)
                ? `<img src="${escapeHTML(company.logo)}" alt="">`
                : `<span>${escapeHTML(company.logo || '📌')}</span>`;
            return `<div class="dropdown-item" onclick="goToCompany(${index})" data-index="${index}">
                <div class="dropdown-item-logo">${logo}</div>
                <div class="dropdown-item-content">
                    <div class="dropdown-item-name">${escapeHTML(company.name)}</div>
                    <div class="dropdown-item-location">📍 ${escapeHTML(company.city || company.country)}</div>
                </div>
            </div>`;
        }).join('') : '<div class="dropdown-empty">No companies found</div>';
        if (matchingIndices.length > 5) {
            dropdown.innerHTML += `<div class="dropdown-see-more">... and ${matchingIndices.length - 5} more results. Keep typing to filter.</div>`;
        }
        dropdown.classList.add('visible');
    }

    function addOption(select, value, label) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
    }

    function populateOptions() {
        const selects = {
            country: document.getElementById('filter-country'),
            employees: document.getElementById('filter-employees'),
            revenue: document.getElementById('filter-revenue'),
            founded: document.getElementById('filter-founded'),
            activity: document.getElementById('filter-activity')
        };
        if (!selects.country) return;

        Object.values(selects).forEach(select => {
            const previous = filters[select.id.replace('filter-', '')];
            select.innerHTML = '';
            addOption(select, '', 'Any');
            select.value = previous;
        });

        [...new Set(markerData.map(company => company.country).filter(Boolean))].sort().forEach(value => addOption(selects.country, value, value));
        employeeRanges.forEach(range => addOption(selects.employees, range.value, range.label));
        [...new Set(markerData.map(company => company.revenueRange).filter(value => value && value !== 'N/A'))].sort().forEach(value => addOption(selects.revenue, value, value));
        const years = markerData.map(company => Number(company.founded)).filter(year => year > 0);
        if (years.length) {
            const firstDecade = Math.floor(Math.min(...years) / 10) * 10;
            const lastDecade = Math.floor(Math.max(...years) / 10) * 10;
            for (let decade = lastDecade; decade >= firstDecade; decade -= 10) {
                addOption(selects.founded, `${decade}-${decade + 9}`, `${decade}–${decade + 9}`);
            }
        }
        [...new Set(markerData.map(company => company.activity || 'Unknown').filter(Boolean))].sort().forEach(value => addOption(selects.activity, value, value));
        Object.entries(selects).forEach(([key, select]) => {
            if ([...select.options].some(option => option.value === filters[key])) select.value = filters[key];
            else filters[key] = '';
        });
    }

    function setupFilterBar() {
        const controls = document.querySelector('.header-controls');
        const search = document.querySelector('.search-wrapper');
        if (!controls || !search) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'filter-control';
        wrapper.innerHTML = `
            <button type="button" id="filter-toggle" class="filter-toggle" aria-expanded="false" aria-controls="filter-panel">
                <span aria-hidden="true">☷</span> Filter <span id="filter-active-count" class="filter-active-count" hidden>0</span>
            </button>
            <div id="filter-panel" class="filter-panel" hidden>
                <div class="filter-panel-heading"><strong>Filter companies</strong><button type="button" id="filter-close" class="filter-close" aria-label="Close filters">×</button></div>
                <label>Country<select id="filter-country"><option value="">Any</option></select></label>
                <label>Number of employees<select id="filter-employees"><option value="">Any</option></select></label>
                <label>Revenue<select id="filter-revenue"><option value="">Any</option></select></label>
                <label>Founded year<select id="filter-founded"><option value="">Any</option></select></label>
                <label>Activity<select id="filter-activity"><option value="">Any</option></select></label>
                <button type="button" id="filter-reset" class="filter-reset">Clear filters</button>
            </div>`;
        controls.insertBefore(wrapper, search);

        const panel = document.getElementById('filter-panel');
        const toggle = document.getElementById('filter-toggle');
        const close = () => { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
        toggle.addEventListener('click', () => {
            panel.hidden = !panel.hidden;
            toggle.setAttribute('aria-expanded', String(!panel.hidden));
        });
        document.getElementById('filter-close').addEventListener('click', close);
        document.getElementById('filter-reset').addEventListener('click', () => {
            Object.keys(filters).forEach(key => { filters[key] = ''; });
            panel.querySelectorAll('select').forEach(select => { select.value = ''; });
            renderSearch(document.getElementById('searchInput').value);
        });
        panel.querySelectorAll('select').forEach(select => select.addEventListener('change', () => {
            const key = select.id.replace('filter-', '');
            filters[key] = select.value;
            renderSearch(document.getElementById('searchInput').value);
        }));
        document.addEventListener('click', event => {
            if (!wrapper.contains(event.target)) close();
        });
        document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    }

    const originalAddCompanyMarkers = window.addCompanyMarkers;
    window.addCompanyMarkers = function () {
        originalAddCompanyMarkers.apply(this, arguments);
        populateOptions();
        renderSearch(document.getElementById('searchInput')?.value || '');
    };

    // Combine text search and all selected filters, and show only matching map markers.
    window.searchCompaniesWithDropdown = renderSearch;
    document.addEventListener('DOMContentLoaded', setupFilterBar);
})();
