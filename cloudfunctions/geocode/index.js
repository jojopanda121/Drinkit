const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// API key stored server-side only
// TODO: Replace with your Tencent Maps API key before deployment
const TENCENT_MAP_KEY = 'UMIBZ-Z6OKT-NMRXS-LEG7O-QVQG3-IAF5S'

const https = require('https')

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          resolve(JSON.parse(data))
        } catch (e) {
          reject(e)
        }
      })
    }).on('error', reject)
  })
}

exports.main = async (event, context) => {
  const { latitude, longitude } = event

  if (!latitude || !longitude) {
    return { code: -1, message: '缺少经纬度参数' }
  }

  try {
    const url = `https://apis.map.qq.com/ws/geocoder/v1/?location=${latitude},${longitude}&key=${TENCENT_MAP_KEY}&get_poi=0`
    const result = await httpGet(url)

    if (result && result.status === 0) {
      const addr = result.result.address_component
      return {
        code: 0,
        data: {
          city: addr.city,
          district: addr.district,
          province: addr.province,
          address: result.result.address
        }
      }
    } else {
      return { code: -1, message: '逆地理编码失败', detail: result }
    }
  } catch (err) {
    console.error('geocode error:', err)
    return { code: -1, message: '逆地理编码失败', error: err.message }
  }
}
