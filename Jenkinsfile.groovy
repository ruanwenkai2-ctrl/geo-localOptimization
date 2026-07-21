pipeline {
    agent {
        node {
            // 指定构建服务器节点
            label "prod-work1-vm"
        }
    }
    options {
        // 禁用默认的代码拉取，避免与 Pull Code 阶段冲突
        skipDefaultCheckout()
        // 保存最近 10 次构建
        buildDiscarder(logRotator(numToKeepStr: '10'))
        // 禁止多个构建同时运行
        disableConcurrentBuilds()
    }
    environment {
        // 项目基本信息
        PROJECT_NAME = "geo-toolkit"
        REGISTRY_URL = "registry-vpc.cn-beijing.aliyuncs.com"
        NAMESPACE = "airdoc"
        // 本项目 Dockerfile 在仓库根目录
        DOCKERFILE = "Dockerfile"
        // 镜像全路径
        IMAGE_NAME = "${REGISTRY_URL}/${NAMESPACE}/${PROJECT_NAME}"
        // docker 镜像仓库证书
        BITBUCKET_COMMON_CREDS = credentials('32cfa91b-a09e-404c-a020-037d0dfda80f')
        // 仓库地址(按实际 GitLab/GitHub 地址替换)
        GIT_REPO = "https://gitlab.airdoc.com/fundus/geo-toolkit.git"
    }

    parameters {
        gitParameter defaultValue: 'main',
                     branchFilter: 'origin/(.*)',
                     name: 'BRANCH_TAG',
                     quickFilterEnabled: true,
                     selectedValue: 'DEFAULT',
                     sortMode: 'DESCENDING_SMART',
                     type: 'PT_BRANCH',
                     useRepository: 'https://gitlab.airdoc.com/fundus/geo-toolkit.git'
    }

    stages {
        stage("Pull Code") {
            steps {
                dir("${PROJECT_NAME}") {
                    checkout([$class: 'GitSCM',
                            branches: [[name: "${params.BRANCH_TAG}"]],
                            doGenerateSubmoduleConfigurations: false,
                            extensions: [[$class: 'CleanBeforeCheckout'], [$class: 'RelativeTargetDirectory', relativeTargetDir: '']],
                            gitTool: 'Default',
                            submoduleCfg: [],
                            userRemoteConfigs: [[url: 'https://gitlab.airdoc.com/fundus/geo-toolkit.git', credentialsId: '550e15c8-32e5-47fb-9ddf-e0e6eee8c2ac']]
                            ])
                }
            }
        }

        stage("Build & Push Image") {
            steps {
                dir("${PROJECT_NAME}") {
                    sh '''
                    set -e
                    # 获取 Git Short Commit ID 用于镜像标签
                    COMMIT_ID=$(git rev-parse --short HEAD)
                    BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
                    TAG="${BRANCH_TAG}-${COMMIT_ID}"
                    FULL_IMAGE="${IMAGE_NAME}:${TAG}"

                    docker login --username=${BITBUCKET_COMMON_CREDS_USR} --password=${BITBUCKET_COMMON_CREDS_PSW} ${REGISTRY_URL}

                    # 构建镜像（注入 GIT_COMMIT / BUILD_DATE 给 Dockerfile LABEL 用）
                    docker build \
                        --build-arg GIT_COMMIT=${COMMIT_ID} \
                        --build-arg BUILD_DATE=${BUILD_DATE} \
                        -f ${DOCKERFILE} \
                        -t ${FULL_IMAGE} \
                        .

                    # 推送镜像
                    docker push ${FULL_IMAGE}

                    # 记录镜像名称供后续阶段使用
                    echo "${FULL_IMAGE}" > image_name.txt
                    '''
                }
            }
        }
    }

    post {
        success {
            echo "镜像构建并推送成功: 见 ${PROJECT_NAME}/image_name.txt"
        }
        failure {
            echo "构建失败,请检查日志"
        }
    }
}
