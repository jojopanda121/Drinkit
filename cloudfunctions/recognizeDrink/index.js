const cloud = require('wx-server-sdk')
const axios = require('axios')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// TODO: Replace with your actual Aliyun API key
const ALIYUN_API_KEY = 'YOUR_ALIYUN_API_KEY'
const API_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'

const DRINK_TYPES = ['啤酒', '葡萄酒', '白酒', '威士忌', '伏特加', '鸡尾酒', '清酒', '其他']

exports.main = async (event, context) => {
  const { fileID } = event
  if (!fileID) {
    return { code: -1, message: '缺少fileID参数' }
  }

  try {
    // Download image from cloud storage
    const fileRes = await cloud.downloadFile({ fileID })
    const buffer = fileRes.fileContent
    const base64Image = buffer.toString('base64')

    // Call Aliyun qwen-vl-plus via dashscope compatible API
    const response = await axios.post(API_URL, {
      model: 'qwen-vl-plus',
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:image/jpeg;base64,${base64Image}` }
          },
          {
            type: 'text',
            text: `请识别这张图片中的酒类饮品。只需要回答以下类别之一：${DRINK_TYPES.join('、')}。如果无法识别或不是酒类饮品，请回答"其他"。只回答类别名称，不要其他内容。`
          }
        ]
      }]
    }, {
      headers: {
        'Authorization': `Bearer ${ALIYUN_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    })

    const answer = response.data.choices[0].message.content.trim()
    // Map to valid drink type
    const drinkType = DRINK_TYPES.find(t => answer.includes(t)) || '其他'

    return { code: 0, data: { drinkType, rawAnswer: answer } }
  } catch (err) {
    console.error('recognizeDrink error:', err)
    return { code: -1, message: '饮品识别失败', error: err.message }
  }
}
