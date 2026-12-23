type SearchParamsLike = {
    get(name: string): string | null
}

export type AiExecutionBoardFilterState = {
    statusFilter: string
    employeeFilter: string
    projectFilter: string
    repositoryFilter: string
}

const STATUS_FILTER_PARAM = 'aiStatusFilter'
const EMPLOYEE_FILTER_PARAM = 'aiEmployeeFilter'
const PROJECT_FILTER_PARAM = 'aiProjectFilter'
const REPOSITORY_FILTER_PARAM = 'aiRepositoryFilter'

function normalizeFilterValue(value: string | null, allValue: string): string {
    if (!value) {
        return allValue
    }

    const trimmedValue = value.trim()
    return trimmedValue.length > 0 ? trimmedValue : allValue
}

function setFilterParam(params: URLSearchParams, name: string, value: string, allValue: string) {
    if (value && value !== allValue) {
        params.set(name, value)
        return
    }

    params.delete(name)
}

export function readAiExecutionBoardFilters(
    searchParams: SearchParamsLike,
    {
        allValue,
        includeProjectFilter = false,
    }: {
        allValue: string
        includeProjectFilter?: boolean
    }
): AiExecutionBoardFilterState {
    return {
        statusFilter: normalizeFilterValue(searchParams.get(STATUS_FILTER_PARAM), allValue),
        employeeFilter: normalizeFilterValue(searchParams.get(EMPLOYEE_FILTER_PARAM), allValue),
        projectFilter: includeProjectFilter
            ? normalizeFilterValue(searchParams.get(PROJECT_FILTER_PARAM), allValue)
            : allValue,
        repositoryFilter: normalizeFilterValue(searchParams.get(REPOSITORY_FILTER_PARAM), allValue),
    }
}

export function buildAiExecutionFilterHref(
    baseHref: string,
    filters: AiExecutionBoardFilterState,
    {
        allValue,
        includeProjectFilter = false,
    }: {
        allValue: string
        includeProjectFilter?: boolean
    }
): string {
    const [pathname, ...queryParts] = baseHref.split('?')
    const params = new URLSearchParams(queryParts.join('?'))

    setFilterParam(params, STATUS_FILTER_PARAM, filters.statusFilter, allValue)
    setFilterParam(params, EMPLOYEE_FILTER_PARAM, filters.employeeFilter, allValue)
    setFilterParam(params, REPOSITORY_FILTER_PARAM, filters.repositoryFilter, allValue)

    if (includeProjectFilter) {
        setFilterParam(params, PROJECT_FILTER_PARAM, filters.projectFilter, allValue)
    } else {
        params.delete(PROJECT_FILTER_PARAM)
    }

    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
}
