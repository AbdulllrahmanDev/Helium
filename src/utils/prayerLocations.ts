export interface CityItem {
	name: string;
	nameAr: string;
	lat: number;
	lon: number;
}

export interface CountryItem {
	country: string;
	countryAr: string;
	cities: CityItem[];
}

export const POPULAR_PRAYER_COUNTRIES: readonly CountryItem[] = [
	{
		country: "Saudi Arabia",
		countryAr: "المملكة العربية السعودية",
		cities: [
			{ name: "Riyadh", nameAr: "الرياض", lat: 24.7136, lon: 46.6753 },
			{ name: "Makkah", nameAr: "مكة المكرمة", lat: 21.3891, lon: 39.8579 },
			{ name: "Madinah", nameAr: "المدينة المنورة", lat: 24.5247, lon: 39.5692 },
			{ name: "Jeddah", nameAr: "جدة", lat: 21.4858, lon: 39.1925 },
			{ name: "Dammam", nameAr: "الدمام", lat: 26.4207, lon: 50.0888 },
			{ name: "Taif", nameAr: "الطائف", lat: 21.2703, lon: 40.4158 },
			{ name: "Tabuk", nameAr: "تبوك", lat: 28.3838, lon: 36.555 },
			{ name: "Buraidah", nameAr: "بريدة", lat: 26.326, lon: 43.975 },
			{ name: "Al Khobar", nameAr: "الخبر", lat: 26.2172, lon: 50.1971 },
			{ name: "Abha", nameAr: "أبها", lat: 18.2164, lon: 42.5053 },
			{ name: "Hail", nameAr: "حائل", lat: 27.5114, lon: 41.7208 },
			{ name: "Najran", nameAr: "نجران", lat: 17.4933, lon: 44.1277 },
			{ name: "Jizan", nameAr: "جازان", lat: 16.8892, lon: 42.5511 },
			{ name: "Yanbu", nameAr: "ينبع", lat: 24.0895, lon: 38.0618 }
		]
	},
	{
		country: "Egypt",
		countryAr: "جمهورية مصر العربية",
		cities: [
			{ name: "Cairo", nameAr: "القاهرة", lat: 30.0444, lon: 31.2357 },
			{ name: "Alexandria", nameAr: "الإسكندرية", lat: 31.2001, lon: 29.9187 },
			{ name: "Giza", nameAr: "الجيزة", lat: 30.0131, lon: 31.2089 },
			{ name: "Mansoura", nameAr: "المنصورة", lat: 31.0409, lon: 31.3785 },
			{ name: "Tanta", nameAr: "طنطا", lat: 30.7865, lon: 31.0004 },
			{ name: "Port Said", nameAr: "بور سعيد", lat: 31.2653, lon: 32.3019 },
			{ name: "Suez", nameAr: "السويس", lat: 29.9668, lon: 32.5498 },
			{ name: "Luxor", nameAr: "الأقصر", lat: 25.6872, lon: 32.6396 },
			{ name: "Aswan", nameAr: "أسوان", lat: 24.0889, lon: 32.8998 },
			{ name: "Zagazig", nameAr: "الزقازيق", lat: 30.5877, lon: 31.502 },
			{ name: "Ismailia", nameAr: "الإسماعيلية", lat: 30.5965, lon: 32.2715 },
			{ name: "Asyut", nameAr: "أسيوط", lat: 27.1783, lon: 31.1859 },
			{ name: "Faiyum", nameAr: "الفيوم", lat: 29.3084, lon: 30.8428 }
		]
	},
	{
		country: "United Arab Emirates",
		countryAr: "الإمارات العربية المتحدة",
		cities: [
			{ name: "Dubai", nameAr: "دبي", lat: 25.2048, lon: 55.2708 },
			{ name: "Abu Dhabi", nameAr: "أبو ظبي", lat: 24.4539, lon: 54.3773 },
			{ name: "Sharjah", nameAr: "الشارقة", lat: 25.3463, lon: 55.4209 },
			{ name: "Ajman", nameAr: "عجمان", lat: 25.4052, lon: 55.5136 },
			{ name: "Ras Al Khaimah", nameAr: "رأس الخيمة", lat: 25.7895, lon: 55.9432 },
			{ name: "Fujairah", nameAr: "الفجيرة", lat: 25.1288, lon: 56.3265 },
			{ name: "Umm Al Quwain", nameAr: "أم القيوين", lat: 25.5647, lon: 55.5552 },
			{ name: "Al Ain", nameAr: "العين", lat: 24.2075, lon: 55.7447 }
		]
	},
	{
		country: "Kuwait",
		countryAr: "دولة الكويت",
		cities: [
			{ name: "Kuwait City", nameAr: "مدينة الكويت", lat: 29.3759, lon: 47.9774 },
			{ name: "Hawalli", nameAr: "حولي", lat: 29.3328, lon: 48.0286 },
			{ name: "Al Ahmadi", nameAr: "الأحمدي", lat: 29.0769, lon: 48.0839 },
			{ name: "Salmiya", nameAr: "السالمية", lat: 29.3339, lon: 48.0761 },
			{ name: "Farwaniya", nameAr: "الفروانية", lat: 29.2775, lon: 47.9586 },
			{ name: "Jahra", nameAr: "الجهراء", lat: 29.3375, lon: 47.6581 }
		]
	},
	{
		country: "Qatar",
		countryAr: "دولة قطر",
		cities: [
			{ name: "Doha", nameAr: "الدوحة", lat: 25.2854, lon: 51.531 },
			{ name: "Al Rayyan", nameAr: "الريان", lat: 25.2919, lon: 51.4244 },
			{ name: "Al Wakrah", nameAr: "الوكرة", lat: 25.1715, lon: 51.6034 },
			{ name: "Al Khor", nameAr: "الخور", lat: 25.6804, lon: 51.4969 },
			{ name: "Umm Salal", nameAr: "أم صلال", lat: 25.4106, lon: 51.4044 }
		]
	},
	{
		country: "Bahrain",
		countryAr: "مملكة البحرين",
		cities: [
			{ name: "Manama", nameAr: "المنامة", lat: 26.2285, lon: 50.586 },
			{ name: "Riffa", nameAr: "الرفاع", lat: 26.13, lon: 50.555 },
			{ name: "Muharraq", nameAr: "المحرق", lat: 26.2572, lon: 50.6119 },
			{ name: "Hamad Town", nameAr: "مدينة حمد", lat: 26.1153, lon: 50.5069 },
			{ name: "Isa Town", nameAr: "مدينة عيسى", lat: 26.1736, lon: 50.5478 }
		]
	},
	{
		country: "Oman",
		countryAr: "سلطنة عُمان",
		cities: [
			{ name: "Muscat", nameAr: "مسقط", lat: 23.588, lon: 58.3829 },
			{ name: "Salalah", nameAr: "صلالة", lat: 17.0151, lon: 54.0924 },
			{ name: "Sohar", nameAr: "صحار", lat: 24.3461, lon: 56.7075 },
			{ name: "Nizwa", nameAr: "نزوى", lat: 22.9333, lon: 57.5333 },
			{ name: "Sur", nameAr: "صور", lat: 22.5667, lon: 59.5289 },
			{ name: "Seeb", nameAr: "السيب", lat: 23.6703, lon: 58.1891 }
		]
	},
	{
		country: "Jordan",
		countryAr: "المملكة الأردنية الهاشمية",
		cities: [
			{ name: "Amman", nameAr: "عمان", lat: 31.9454, lon: 35.9284 },
			{ name: "Zarqa", nameAr: "الزرقاء", lat: 32.0728, lon: 36.088 },
			{ name: "Irbid", nameAr: "إربد", lat: 32.5568, lon: 35.8469 },
			{ name: "Aqaba", nameAr: "العقبة", lat: 29.5321, lon: 35.0063 },
			{ name: "Salt", nameAr: "السلط", lat: 32.0392, lon: 35.7272 },
			{ name: "Madaba", nameAr: "مادبا", lat: 31.7197, lon: 35.7956 }
		]
	},
	{
		country: "Palestine",
		countryAr: "دولة فلسطين",
		cities: [
			{ name: "Jerusalem", nameAr: "القدس الشريف", lat: 31.7683, lon: 35.2137 },
			{ name: "Gaza", nameAr: "غزة", lat: 31.5017, lon: 34.4668 },
			{ name: "Ramallah", nameAr: "رام الله", lat: 31.9038, lon: 35.2034 },
			{ name: "Nablus", nameAr: "نابلس", lat: 32.2211, lon: 35.2544 },
			{ name: "Hebron", nameAr: "الخليل", lat: 31.5326, lon: 35.0998 },
			{ name: "Jenin", nameAr: "جنين", lat: 32.4607, lon: 35.3007 },
			{ name: "Bethlehem", nameAr: "بيت لحم", lat: 31.7054, lon: 35.2024 }
		]
	},
	{
		country: "Morocco",
		countryAr: "المملكة المغربية",
		cities: [
			{ name: "Casablanca", nameAr: "الدار البيضاء", lat: 33.5731, lon: -7.5898 },
			{ name: "Rabat", nameAr: "الرباط", lat: 34.0209, lon: -6.8416 },
			{ name: "Marrakech", nameAr: "مراكش", lat: 31.6295, lon: -7.9811 },
			{ name: "Fes", nameAr: "فاس", lat: 34.0181, lon: -5.0078 },
			{ name: "Tangier", nameAr: "طنجة", lat: 35.7595, lon: -5.834 },
			{ name: "Agadir", nameAr: "أكادير", lat: 30.4278, lon: -9.5981 },
			{ name: "Meknes", nameAr: "مكناس", lat: 33.8935, lon: -5.5473 }
		]
	},
	{
		country: "Algeria",
		countryAr: "الجمهورية الجزائرية",
		cities: [
			{ name: "Algiers", nameAr: "الجزائر العاصمة", lat: 36.7538, lon: 3.0588 },
			{ name: "Oran", nameAr: "وهران", lat: 35.6969, lon: -0.6331 },
			{ name: "Constantine", nameAr: "قسنطينة", lat: 36.365, lon: 6.6147 },
			{ name: "Annaba", nameAr: "عنابة", lat: 36.9, lon: 7.7667 },
			{ name: "Blida", nameAr: "البليدة", lat: 36.47, lon: 2.83 },
			{ name: "Setif", nameAr: "سطيف", lat: 36.1911, lon: 5.4137 }
		]
	},
	{
		country: "Tunisia",
		countryAr: "الجمهورية التونسية",
		cities: [
			{ name: "Tunis", nameAr: "تونس العاصمة", lat: 36.8065, lon: 10.1815 },
			{ name: "Sfax", nameAr: "صفاقس", lat: 34.7406, lon: 10.7603 },
			{ name: "Sousse", nameAr: "سوسة", lat: 35.8256, lon: 10.6369 },
			{ name: "Kairouan", nameAr: "القيروان", lat: 35.6781, lon: 10.0963 },
			{ name: "Bizerte", nameAr: "بنزرت", lat: 37.2744, lon: 9.8739 }
		]
	},
	{
		country: "Iraq",
		countryAr: "جمهورية العراق",
		cities: [
			{ name: "Baghdad", nameAr: "بغداد", lat: 33.3152, lon: 44.3661 },
			{ name: "Basra", nameAr: "البصرة", lat: 30.5085, lon: 47.7804 },
			{ name: "Mosul", nameAr: "الموصل", lat: 36.335, lon: 43.1189 },
			{ name: "Erbil", nameAr: "أربيل", lat: 36.1901, lon: 44.0091 },
			{ name: "Najaf", nameAr: "النجف", lat: 32.0, lon: 44.33 },
			{ name: "Karbala", nameAr: "كربلاء", lat: 32.616, lon: 44.0249 }
		]
	},
	{
		country: "Turkey",
		countryAr: "الجمهورية التركية",
		cities: [
			{ name: "Istanbul", nameAr: "إسطنبول", lat: 41.0082, lon: 28.9784 },
			{ name: "Ankara", nameAr: "أنقرة", lat: 39.9334, lon: 32.8597 },
			{ name: "Izmir", nameAr: "إزمير", lat: 38.4237, lon: 27.1428 },
			{ name: "Bursa", nameAr: "بورصة", lat: 40.1885, lon: 29.061 },
			{ name: "Antalya", nameAr: "أنطاليا", lat: 36.8969, lon: 30.7133 },
			{ name: "Konya", nameAr: "قونية", lat: 37.8746, lon: 32.4932 }
		]
	},
	{
		country: "Syria",
		countryAr: "الجمهورية العربية السورية",
		cities: [
			{ name: "Damascus", nameAr: "دمشق", lat: 33.5138, lon: 36.2765 },
			{ name: "Aleppo", nameAr: "حلب", lat: 36.2021, lon: 37.1343 },
			{ name: "Homs", nameAr: "حمص", lat: 34.7324, lon: 36.7137 },
			{ name: "Latakia", nameAr: "اللاذقية", lat: 35.5317, lon: 35.7901 }
		]
	},
	{
		country: "Lebanon",
		countryAr: "الجمهورية اللبنانية",
		cities: [
			{ name: "Beirut", nameAr: "بيروت", lat: 33.8938, lon: 35.5018 },
			{ name: "Tripoli", nameAr: "طرابلس", lat: 34.4367, lon: 35.8497 },
			{ name: "Sidon", nameAr: "صيدا", lat: 33.5571, lon: 35.3729 }
		]
	},
	{
		country: "Yemen",
		countryAr: "الجمهورية اليمنية",
		cities: [
			{ name: "Sana'a", nameAr: "صنعاء", lat: 15.3694, lon: 44.191 },
			{ name: "Aden", nameAr: "عدن", lat: 12.7855, lon: 45.0187 },
			{ name: "Taiz", nameAr: "تعز", lat: 13.5795, lon: 44.0209 },
			{ name: "Mukalla", nameAr: "المكلا", lat: 14.5425, lon: 49.1242 }
		]
	},
	{
		country: "Libya",
		countryAr: "دولة ليبيا",
		cities: [
			{ name: "Tripoli", nameAr: "طرابلس الغرب", lat: 32.8872, lon: 13.1913 },
			{ name: "Benghazi", nameAr: "بنغازي", lat: 32.1194, lon: 20.0868 },
			{ name: "Misrata", nameAr: "مصراتة", lat: 32.3754, lon: 15.0925 }
		]
	},
	{
		country: "Sudan",
		countryAr: "جمهورية السودان",
		cities: [
			{ name: "Khartoum", nameAr: "الخرطوم", lat: 15.5007, lon: 32.5599 },
			{ name: "Omdurman", nameAr: "أم درمان", lat: 15.6445, lon: 32.4777 },
			{ name: "Port Sudan", nameAr: "بورتسودان", lat: 19.6158, lon: 37.2164 }
		]
	},
	{
		country: "United Kingdom",
		countryAr: "المملكة المتحدة",
		cities: [
			{ name: "London", nameAr: "لندن", lat: 51.5074, lon: -0.1278 },
			{ name: "Birmingham", nameAr: "برمنغهام", lat: 52.4862, lon: -1.8904 },
			{ name: "Manchester", nameAr: "مانشستر", lat: 53.4808, lon: -2.2426 },
			{ name: "Leeds", nameAr: "ليدز", lat: 53.8008, lon: -1.5491 },
			{ name: "Glasgow", nameAr: "غلاسكو", lat: 55.8642, lon: -4.2518 }
		]
	},
	{
		country: "United States",
		countryAr: "الولايات المتحدة الأمريكية",
		cities: [
			{ name: "New York", nameAr: "نيويورك", lat: 40.7128, lon: -74.006 },
			{ name: "Los Angeles", nameAr: "لوس أنجلوس", lat: 34.0522, lon: -118.2437 },
			{ name: "Chicago", nameAr: "شيكاغو", lat: 41.8781, lon: -87.6298 },
			{ name: "Houston", nameAr: "هيوستن", lat: 29.7604, lon: -95.3698 },
			{ name: "Dallas", nameAr: "دالاس", lat: 32.7767, lon: -96.797 },
			{ name: "Washington DC", nameAr: "واشنطن", lat: 38.9072, lon: -77.0369 }
		]
	},
	{
		country: "Canada",
		countryAr: "كندا",
		cities: [
			{ name: "Toronto", nameAr: "تورونتو", lat: 43.6532, lon: -79.3832 },
			{ name: "Montreal", nameAr: "مونتريال", lat: 45.5017, lon: -73.5673 },
			{ name: "Vancouver", nameAr: "فانكوفر", lat: 49.2827, lon: -123.1207 },
			{ name: "Calgary", nameAr: "كالغاري", lat: 51.0447, lon: -114.0719 },
			{ name: "Ottawa", nameAr: "أوتاوا", lat: 45.4215, lon: -75.6972 }
		]
	},
	{
		country: "Germany",
		countryAr: "ألمانيا",
		cities: [
			{ name: "Berlin", nameAr: "برلين", lat: 52.52, lon: 13.405 },
			{ name: "Munich", nameAr: "ميونخ", lat: 48.1351, lon: 11.582 },
			{ name: "Frankfurt", nameAr: "فرانكفورت", lat: 50.1109, lon: 8.6821 },
			{ name: "Hamburg", nameAr: "هامبورغ", lat: 53.5511, lon: 9.9937 },
			{ name: "Cologne", nameAr: "كولونيا", lat: 50.9375, lon: 6.9603 }
		]
	},
	{
		country: "France",
		countryAr: "فرنسا",
		cities: [
			{ name: "Paris", nameAr: "باريس", lat: 48.8566, lon: 2.3522 },
			{ name: "Marseille", nameAr: "مارسيليا", lat: 43.2965, lon: 5.3698 },
			{ name: "Lyon", nameAr: "ليون", lat: 45.764, lon: 4.8357 },
			{ name: "Toulouse", nameAr: "تولوز", lat: 43.6047, lon: 1.4442 }
		]
	},
	{
		country: "Pakistan",
		countryAr: "باكستان",
		cities: [
			{ name: "Karachi", nameAr: "كراتشي", lat: 24.8607, lon: 67.0011 },
			{ name: "Lahore", nameAr: "لاهور", lat: 31.5204, lon: 74.3587 },
			{ name: "Islamabad", nameAr: "إسلام آباد", lat: 33.6844, lon: 73.0479 },
			{ name: "Rawalpindi", nameAr: "راولبندي", lat: 33.5651, lon: 73.0169 }
		]
	},
	{
		country: "Indonesia",
		countryAr: "إندونيسيا",
		cities: [
			{ name: "Jakarta", nameAr: "جاكرتا", lat: -6.2088, lon: 106.8456 },
			{ name: "Surabaya", nameAr: "سورابايا", lat: -7.2575, lon: 112.7521 },
			{ name: "Bandung", nameAr: "باندونغ", lat: -6.9175, lon: 107.6191 },
			{ name: "Medan", nameAr: "ميدان", lat: 3.5952, lon: 98.6722 }
		]
	},
	{
		country: "Malaysia",
		countryAr: "ماليزيا",
		cities: [
			{ name: "Kuala Lumpur", nameAr: "كوالالمبور", lat: 3.139, lon: 101.6869 },
			{ name: "George Town", nameAr: "جورج تاون", lat: 5.4141, lon: 100.3288 },
			{ name: "Johor Bahru", nameAr: "جوهر بهرو", lat: 1.4927, lon: 103.7414 }
		]
	}
];

export function findCountry(countryName: string): CountryItem | undefined {
	if (!countryName) return undefined;
	const lower = countryName.toLowerCase().trim();
	return POPULAR_PRAYER_COUNTRIES.find(
		(c) =>
			c.country.toLowerCase() === lower ||
			c.countryAr.toLowerCase() === lower ||
			c.country.toLowerCase().includes(lower) ||
			lower.includes(c.country.toLowerCase())
	);
}

/**
 * Matches a city by English or Arabic name against the offline database.
 * When `countryName` is provided, prioritizes a match inside that country.
 */
export function findBuiltInCity(
	cityName: string,
	countryName?: string
): { city: CityItem; country: CountryItem } | undefined {
	const needle = cityName.toLowerCase().trim();
	if (!needle) return undefined;

	const matchesCity = (city: CityItem) =>
		city.name.toLowerCase().trim() === needle || city.nameAr.toLowerCase().trim() === needle;

	if (countryName && countryName.trim()) {
		const matchedCountry = findCountry(countryName);
		if (matchedCountry) {
			const hit = matchedCountry.cities.find(matchesCity);
			if (hit) return { city: hit, country: matchedCountry };
		}
	}

	for (const country of POPULAR_PRAYER_COUNTRIES) {
		const hit = country.cities.find(matchesCity);
		if (hit) return { city: hit, country };
	}

	return undefined;
}
