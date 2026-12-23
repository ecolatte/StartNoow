/**
 * 客户相关选项常量
 */

// 国家列表
export const COUNTRIES = [
    { value: 'CN', label: '中国' },
    { value: 'US', label: '美国' },
    { value: 'JP', label: '日本' },
    { value: 'KR', label: '韩国' },
    { value: 'SG', label: '新加坡' },
    { value: 'GB', label: '英国' },
    { value: 'DE', label: '德国' },
    { value: 'FR', label: '法国' },
    { value: 'AU', label: '澳大利亚' },
    { value: 'CA', label: '加拿大' },
    { value: 'OTHER', label: '其他' },
] as const

// 中国省份/直辖市
export const CHINA_PROVINCES = [
    { value: '北京', label: '北京市' },
    { value: '上海', label: '上海市' },
    { value: '天津', label: '天津市' },
    { value: '重庆', label: '重庆市' },
    { value: '河北', label: '河北省' },
    { value: '山西', label: '山西省' },
    { value: '辽宁', label: '辽宁省' },
    { value: '吉林', label: '吉林省' },
    { value: '黑龙江', label: '黑龙江省' },
    { value: '江苏', label: '江苏省' },
    { value: '浙江', label: '浙江省' },
    { value: '安徽', label: '安徽省' },
    { value: '福建', label: '福建省' },
    { value: '江西', label: '江西省' },
    { value: '山东', label: '山东省' },
    { value: '河南', label: '河南省' },
    { value: '湖北', label: '湖北省' },
    { value: '湖南', label: '湖南省' },
    { value: '广东', label: '广东省' },
    { value: '海南', label: '海南省' },
    { value: '四川', label: '四川省' },
    { value: '贵州', label: '贵州省' },
    { value: '云南', label: '云南省' },
    { value: '陕西', label: '陕西省' },
    { value: '甘肃', label: '甘肃省' },
    { value: '青海', label: '青海省' },
    { value: '内蒙古', label: '内蒙古自治区' },
    { value: '广西', label: '广西壮族自治区' },
    { value: '西藏', label: '西藏自治区' },
    { value: '宁夏', label: '宁夏回族自治区' },
    { value: '新疆', label: '新疆维吾尔自治区' },
    { value: '香港', label: '香港特别行政区' },
    { value: '澳门', label: '澳门特别行政区' },
    { value: '台湾', label: '台湾省' },
] as const

// 中国主要城市（按省份分组）
export const CHINA_CITIES: Record<string, { value: string; label: string }[]> = {
    '北京': [{ value: '北京', label: '北京市' }],
    '上海': [{ value: '上海', label: '上海市' }],
    '天津': [{ value: '天津', label: '天津市' }],
    '重庆': [{ value: '重庆', label: '重庆市' }],
    '河北': [
        { value: '石家庄', label: '石家庄市' },
        { value: '唐山', label: '唐山市' },
        { value: '保定', label: '保定市' },
        { value: '廊坊', label: '廊坊市' },
    ],
    '江苏': [
        { value: '南京', label: '南京市' },
        { value: '苏州', label: '苏州市' },
        { value: '无锡', label: '无锡市' },
        { value: '常州', label: '常州市' },
        { value: '南通', label: '南通市' },
    ],
    '浙江': [
        { value: '杭州', label: '杭州市' },
        { value: '宁波', label: '宁波市' },
        { value: '温州', label: '温州市' },
        { value: '嘉兴', label: '嘉兴市' },
        { value: '绍兴', label: '绍兴市' },
    ],
    '广东': [
        { value: '广州', label: '广州市' },
        { value: '深圳', label: '深圳市' },
        { value: '东莞', label: '东莞市' },
        { value: '佛山', label: '佛山市' },
        { value: '珠海', label: '珠海市' },
    ],
    '山东': [
        { value: '济南', label: '济南市' },
        { value: '青岛', label: '青岛市' },
        { value: '烟台', label: '烟台市' },
        { value: '潍坊', label: '潍坊市' },
    ],
    '四川': [
        { value: '成都', label: '成都市' },
        { value: '绵阳', label: '绵阳市' },
        { value: '德阳', label: '德阳市' },
    ],
    '湖北': [
        { value: '武汉', label: '武汉市' },
        { value: '宜昌', label: '宜昌市' },
        { value: '襄阳', label: '襄阳市' },
    ],
    '湖南': [
        { value: '长沙', label: '长沙市' },
        { value: '株洲', label: '株洲市' },
        { value: '湘潭', label: '湘潭市' },
    ],
    '福建': [
        { value: '福州', label: '福州市' },
        { value: '厦门', label: '厦门市' },
        { value: '泉州', label: '泉州市' },
    ],
    '辽宁': [
        { value: '沈阳', label: '沈阳市' },
        { value: '大连', label: '大连市' },
        { value: '鞍山', label: '鞍山市' },
    ],
    '陕西': [
        { value: '西安', label: '西安市' },
        { value: '咸阳', label: '咸阳市' },
        { value: '宝鸡', label: '宝鸡市' },
    ],
    '河南': [
        { value: '郑州', label: '郑州市' },
        { value: '洛阳', label: '洛阳市' },
        { value: '开封', label: '开封市' },
    ],
    '安徽': [
        { value: '合肥', label: '合肥市' },
        { value: '芜湖', label: '芜湖市' },
        { value: '蚌埠', label: '蚌埠市' },
    ],
    '江西': [
        { value: '南昌', label: '南昌市' },
        { value: '九江', label: '九江市' },
        { value: '赣州', label: '赣州市' },
    ],
    '山西': [
        { value: '太原', label: '太原市' },
        { value: '大同', label: '大同市' },
    ],
    '吉林': [
        { value: '长春', label: '长春市' },
        { value: '吉林', label: '吉林市' },
    ],
    '黑龙江': [
        { value: '哈尔滨', label: '哈尔滨市' },
        { value: '大庆', label: '大庆市' },
    ],
    '云南': [
        { value: '昆明', label: '昆明市' },
        { value: '大理', label: '大理市' },
    ],
    '贵州': [
        { value: '贵阳', label: '贵阳市' },
        { value: '遵义', label: '遵义市' },
    ],
    '甘肃': [
        { value: '兰州', label: '兰州市' },
    ],
    '青海': [
        { value: '西宁', label: '西宁市' },
    ],
    '海南': [
        { value: '海口', label: '海口市' },
        { value: '三亚', label: '三亚市' },
    ],
    '内蒙古': [
        { value: '呼和浩特', label: '呼和浩特市' },
        { value: '包头', label: '包头市' },
    ],
    '广西': [
        { value: '南宁', label: '南宁市' },
        { value: '桂林', label: '桂林市' },
    ],
    '西藏': [
        { value: '拉萨', label: '拉萨市' },
    ],
    '宁夏': [
        { value: '银川', label: '银川市' },
    ],
    '新疆': [
        { value: '乌鲁木齐', label: '乌鲁木齐市' },
    ],
    '香港': [{ value: '香港', label: '香港' }],
    '澳门': [{ value: '澳门', label: '澳门' }],
    '台湾': [
        { value: '台北', label: '台北市' },
        { value: '高雄', label: '高雄市' },
    ],
}

// 国民经济行业分类（GB/T 4754-2017）- 简化版
export const INDUSTRIES = [
    { value: 'A', label: '农、林、牧、渔业' },
    { value: 'B', label: '采矿业' },
    { value: 'C', label: '制造业' },
    { value: 'D', label: '电力、热力、燃气及水生产和供应业' },
    { value: 'E', label: '建筑业' },
    { value: 'F', label: '批发和零售业' },
    { value: 'G', label: '交通运输、仓储和邮政业' },
    { value: 'H', label: '住宿和餐饮业' },
    { value: 'I', label: '信息传输、软件和信息技术服务业' },
    { value: 'J', label: '金融业' },
    { value: 'K', label: '房地产业' },
    { value: 'L', label: '租赁和商务服务业' },
    { value: 'M', label: '科学研究和技术服务业' },
    { value: 'N', label: '水利、环境和公共设施管理业' },
    { value: 'O', label: '居民服务、修理和其他服务业' },
    { value: 'P', label: '教育' },
    { value: 'Q', label: '卫生和社会工作' },
    { value: 'R', label: '文化、体育和娱乐业' },
    { value: 'S', label: '公共管理、社会保障和社会组织' },
    { value: 'T', label: '国际组织' },
] as const

// 行业细分（常用）
export const INDUSTRY_DETAILS: Record<string, { value: string; label: string }[]> = {
    'I': [
        { value: 'I-软件开发', label: '软件开发' },
        { value: 'I-互联网服务', label: '互联网服务' },
        { value: 'I-信息技术咨询', label: '信息技术咨询' },
        { value: 'I-电信服务', label: '电信服务' },
        { value: 'I-数据处理', label: '数据处理' },
    ],
    'J': [
        { value: 'J-银行', label: '银行' },
        { value: 'J-证券', label: '证券' },
        { value: 'J-保险', label: '保险' },
        { value: 'J-基金', label: '基金' },
        { value: 'J-投资', label: '投资' },
    ],
    'C': [
        { value: 'C-电子设备', label: '电子设备制造' },
        { value: 'C-汽车制造', label: '汽车制造' },
        { value: 'C-医药制造', label: '医药制造' },
        { value: 'C-食品加工', label: '食品加工' },
        { value: 'C-纺织服装', label: '纺织服装' },
    ],
    'M': [
        { value: 'M-研发服务', label: '研发服务' },
        { value: 'M-工程设计', label: '工程设计' },
        { value: 'M-咨询服务', label: '咨询服务' },
    ],
    'F': [
        { value: 'F-批发', label: '批发' },
        { value: 'F-零售', label: '零售' },
        { value: 'F-电商', label: '电子商务' },
    ],
    'Q': [
        { value: 'Q-医院', label: '医院' },
        { value: 'Q-诊所', label: '诊所' },
        { value: 'Q-医疗器械', label: '医疗器械' },
    ],
}

// 格式化地区显示
export function formatRegion(country: string, province?: string, city?: string): string {
    if (country === 'CN') {
        // 中国境内只显示省市
        if (city && province && city !== province) {
            return `${province} ${city}`
        }
        return province || ''
    }
    // 国外显示国家名
    const countryLabel = COUNTRIES.find(c => c.value === country)?.label || country
    return countryLabel
}

// 解析地区字符串
export function parseRegion(region: string): { country: string; province: string; city: string } {
    if (!region) {
        return { country: 'CN', province: '', city: '' }
    }

    // 检查是否是国外
    const foreignCountry = COUNTRIES.find(c => c.value !== 'CN' && c.label === region)
    if (foreignCountry) {
        return { country: foreignCountry.value, province: '', city: '' }
    }

    // 中国境内，尝试解析省市
    const parts = region.split(' ')
    if (parts.length >= 2) {
        return { country: 'CN', province: parts[0], city: parts[1] }
    }

    // 只有省份
    const province = CHINA_PROVINCES.find(p => p.value === region || p.label === region)
    if (province) {
        return { country: 'CN', province: province.value, city: '' }
    }

    return { country: 'CN', province: region, city: '' }
}

// 获取行业显示名称
export function getIndustryLabel(industryValue: string): string {
    // 检查是否是细分行业
    for (const details of Object.values(INDUSTRY_DETAILS)) {
        const detail = details.find(d => d.value === industryValue)
        if (detail) return detail.label
    }
    // 检查是否是大类
    const industry = INDUSTRIES.find(i => i.value === industryValue)
    return industry?.label || industryValue
}
