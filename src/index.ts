import {
    basekit,
    FieldType,
    FieldComponent,
    FieldCode,
    AuthorizationType
} from '@lark-opdev/block-basekit-server-api';

// 配置域名白名单
basekit.addDomainList([
    'api.apiyi.com',
    'googleusercontent.com',
    'googleapis.com',
    'gstatic.com',
    'internal-api-drive-stream.feishu.cn',
    'game.kulisha.cn',
]);

basekit.addField({
    options: {
        disableAutoUpdate: false,
    },

    // 定义表单 UI
    formItems: [
        // --- 修改开始：拆分为4个独立的图片输入框 ---
        {
            key: 'image_1',
            label: '图片 1 (主图)',
            component: FieldComponent.FieldSelect,
            props: {
                supportType: [FieldType.Attachment],
            },
            validator: {
                required: true, // 第一张设为必填
            }
        },
        {
            key: 'image_2',
            label: '图片 2 (选填)',
            component: FieldComponent.FieldSelect,
            props: {
                supportType: [FieldType.Attachment],
            },
            validator: {
                required: false,
            }
        },
        {
            key: 'image_3',
            label: '图片 3 (选填)',
            component: FieldComponent.FieldSelect,
            props: {
                supportType: [FieldType.Attachment],
            },
            validator: {
                required: false,
            }
        },
        {
            key: 'image_4',
            label: '图片 4 (选填)',
            component: FieldComponent.FieldSelect,
            props: {
                supportType: [FieldType.Attachment],
            },
            validator: {
                required: false,
            }
        },
        // --- 修改结束 ---
        {
            key: 'prompt',
            label: '提示词',
            component: FieldComponent.Input,
            props: {
                placeholder: '例如：将这几张图片融合为一张场景图',
            },
            validator: {
                required: true,
            }
        },
        {
            key: 'aspect_ratio',
            label: '图片比例',
            component: FieldComponent.SingleSelect,
            props: {
                options: [{
                    label: '16:9',
                    value: '16:9'
                },
                    {
                        label: '1:1',
                        value: '1:1'
                    },
                    {
                        label: '4:3',
                        value: '4:3'
                    },
                    {
                        label: '3:2',
                        value: '3:2'
                    },
                    {
                        label: '2:3',
                        value: '2:3'
                    },
                    {
                        label: '3:4',
                        value: '3:4'
                    },
                    {
                        label: '9:16',
                        value: '9:16'
                    }
                ],
                placeholder: '选择图片比例',
            },
            validator: {
                required: true,
            }
        },
        {
            key: 'image_size',
            label: '图片尺寸',
            component: FieldComponent.SingleSelect,
            props: {
                options: [{
                    label: '2K',
                    value: '2K'
                },
                    {
                        label: '1K',
                        value: '1K'
                    }
                ],
                placeholder: '选择图片尺寸',
            },
            validator: {
                required: true,
            }
        }
    ],

    // 定义返回结果类型
    resultType: {
        type: FieldType.Attachment,
    },

    // 执行逻辑
    execute: async (formItemParams, context) => {
        const {
            // 获取4个独立的图片字段
            image_1,
            image_2,
            image_3,
            image_4,
            prompt,
            aspect_ratio,
            image_size
        } = formItemParams;

        const {
            fetch,
            isNeedPayPack,
            hasQuota
        } = context;


        // 检查额度
        if (isNeedPayPack && !hasQuota) {
            return {
                code: FieldCode.QuotaExhausted,
                msg: '没有可用的额度'
            };
        }

        try {
            // --- 修改逻辑：收集有效图片 ---
            // 将4个输入源放入数组
            const rawInputs = [image_1, image_2, image_3, image_4];
            const targetImages = [];

            // 遍历每个输入源，如果存在附件，取第一个附件
            rawInputs.forEach(input => {
                if (input && Array.isArray(input) && input.length > 0) {
                    // 只取每个字段中的第1张图片，确保符合"单张图片"的定义
                    targetImages.push(input[0]);
                }
            });

            // 1. 检查是否有有效图片
            if (targetImages.length === 0) {
                return {
                    code: FieldCode.ConfigError,
                    msg: '请至少设置一张图片（图片 1 为必填项）'
                };
            }

            // 2. 处理多张图片：并发下载并转为 Base64
            const processedImagesParts = await Promise.all(targetImages.map(async (img) => {
                // 下载图片
                const imageResponse = await fetch(img.tmp_url);
                if (!imageResponse.ok) {
                    throw new Error(`获取图片失败 (${img.name}): ${imageResponse.status}`);
                }

                // 转 Base64
                const arrayBuffer = await imageResponse.arrayBuffer();
                const buffer = Buffer.from(arrayBuffer);
                const base64Image = buffer.toString('base64');

                // 返回符合 Gemini API 格式的 part 对象
                return {
                    inline_data: {
                        mime_type: img.type || 'image/png', // 优先使用附件自身的类型
                        data: base64Image
                    }
                };
            }));

            // 3. 构建 API 请求 Payload
            // 结构：[...所有图片, { text: 提示词 }]
            const requestParts = [
                ...processedImagesParts,
                {
                    text: prompt
                }
            ];

            const apiUrl = "https://api.apiyi.com/v1beta/models/gemini-3-pro-image-preview:generateContent";

            const payload = {
                contents: [{
                    parts: requestParts
                }],
                generationConfig: {
                    responseModalities: ["IMAGE"],
                    imageConfig: {
                        aspectRatio: aspect_ratio.value,
                        imageSize: image_size.value
                    }
                }
            };
            console.log("开始调用生成接口");
            // 4. 调用 Gemini API
            const aiResponse = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer sk-ApHCpS08MdI9sY5g7dC8C9545b0049FdBf1067C82521Bd50`
                },
                body: JSON.stringify(payload)
            });
            console.log("生成图片返回",aiResponse.text());
            if (!aiResponse.ok) {
                const errorText = await aiResponse.text();
                return {
                    code: FieldCode.Error,
                    msg: `API请求失败 (${aiResponse.status}): ${errorText}`
                };
            }

            const result = await aiResponse.json();

            // 5. 解析并上传结果
            if (result.candidates && result.candidates.length > 0) {
                const candidate = result.candidates[0];
                if (candidate.content && candidate.content.parts && candidate.content.parts.length > 0) {
                    const imagePart = candidate.content.parts[0];

                    if (imagePart.inlineData && imagePart.inlineData.data) {
                        const imageData = imagePart.inlineData.data;
                        const mimeType = imagePart.inlineData.mime_type || 'image/png';

                        console.log('找到生成的图片数据，准备上传到 Minio');

                        // 直接上传到 Minio
                        const uploadResult = await publicMinioUpload(imageData, mimeType, context);

                        if (!uploadResult.success) {
                            return {
                                code: FieldCode.Error,
                                msg: `图片上传到Minio失败: ${uploadResult.error}`
                            };
                        }

                        console.log('图片上传成功，URL:', uploadResult.url);

                        return {
                            code: FieldCode.Success,
                            data: [{
                                name: `gemini_output_${Date.now()}.png`,
                                content: uploadResult.url,
                                contentType: 'attachment/url',
                            }]
                        };
                    }
                }
            }

            return {
                code: FieldCode.Error,
                msg: 'API返回结果格式异常或未生成图片'
            };

        } catch (error) {
            console.error(error);
            return {
                code: FieldCode.Error,
                msg: `执行异常: ${error instanceof Error ? error.message : String(error)}`
            };
        }
    },
});

// Minio 上传辅助函数
async function publicMinioUpload(base64Data, mimeType, context) {
    const minioConfig = {
        endpoint: 'game.kulisha.cn',
        bucketName: 'open',
        useSSL: true
    };

    const objectName = `images/gemini_${Date.now()}.png`;
    const buffer = Buffer.from(base64Data, 'base64');

    const uploadUrl = `http${minioConfig.useSSL ? 's' : ''}://${minioConfig.endpoint}/${minioConfig.bucketName}/${objectName}`;

    try {
        const response = await context.fetch(uploadUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': mimeType,
                'Content-Length': buffer.length.toString()
            },
            body: buffer
        });

        if (response.ok) {
            return {
                success: true,
                url: uploadUrl
            };
        } else {
            return {
                success: false,
                error: `上传失败: ${response.status}`
            };
        }
    } catch (e) {
        return {
            success: false,
            error: `上传异常: ${e.message}`
        };
    }
}

export default basekit;
