pipeline {
    agent none

    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
        timestamps()
    }

    parameters {
        booleanParam(name: 'PUBLISH_TO_ECR', defaultValue: false,
            description: 'Publish scanned images from the protected main branch')
    }

    stages {
        stage('Build and scan') {
            agent { label 'asset-manager-ci' }
            stages {
                stage('Checkout') {
                    steps {
                        deleteDir()
                        checkout scm
                        script {
                            def commit = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                            env.IMAGE_TAG = "${commit}-${env.BUILD_NUMBER}"
                        }
                        sh 'gitleaks git --redact --no-banner .'
                    }
                }

                stage('Tests') {
                    steps {
                        sh '''
                            set -eu
                            python3 -m venv .venv
                            .venv/bin/pip install -r backend/requirements.txt coverage==7.10.7
                            .venv/bin/coverage run --source=backend -m unittest discover -s backend -v
                            .venv/bin/coverage xml -o coverage.xml
                            npm ci --prefix frontend
                            npm run lint --prefix frontend
                            VITE_API_URL='' npm run build --prefix frontend
                        '''
                    }
                }

                stage('SonarQube analysis') {
                    when { branch 'main' }
                    steps {
                        withSonarQubeEnv('asset-manager-sonarqube') {
                            sh 'sonar-scanner'
                        }
                        timeout(time: 10, unit: 'MINUTES') {
                            waitForQualityGate abortPipeline: true
                        }
                    }
                }

                stage('Build Docker images') {
                    steps {
                        sh '''
                            set -eu
                            docker build --tag "asset-manager-backend:$IMAGE_TAG" backend
                            docker build --build-arg VITE_API_URL= --tag "asset-manager-frontend:$IMAGE_TAG" frontend
                        '''
                    }
                }

                stage('Trivy image gates') {
                    steps {
                        sh '''
                            set -eu
                            for component in backend frontend; do
                                image="asset-manager-$component:$IMAGE_TAG"
                                trivy image --format cyclonedx --output "$component.sbom.json" "$image"
                                trivy image --scanners secret --exit-code 1 "$image"
                                trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$image"
                            done
                        '''
                    }
                    post {
                        always {
                            archiveArtifacts artifacts: '*.sbom.json', allowEmptyArchive: true
                        }
                    }
                }

                stage('Publish to ECR') {
                    when {
                        allOf {
                            branch 'main'
                            expression { params.PUBLISH_TO_ECR }
                        }
                    }
                    environment {
                        AWS_DEFAULT_REGION = 'ap-south-2'
                        EXPECTED_AWS_ACCOUNT = '117055831074'
                    }
                    steps {
                        sh '''
                            set -eu
                            account="$(aws sts get-caller-identity --query Account --output text)"
                            test "$account" = "$EXPECTED_AWS_ACCOUNT"
                            registry="$account.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com"
                            export DOCKER_CONFIG="$(mktemp -d)"
                            trap 'rm -rf "$DOCKER_CONFIG"' EXIT
                            aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
                            for component in backend frontend; do
                                repo="asset-manager-$component"
                                remote="$registry/$repo:$IMAGE_TAG"
                                docker tag "$repo:$IMAGE_TAG" "$remote"
                                docker push "$remote"
                                digest="$(aws ecr describe-images --repository-name "$repo" --image-ids "imageTag=$IMAGE_TAG" --query 'imageDetails[0].imageDigest' --output text)"
                                case "$digest" in sha256:*) ;; *) exit 1 ;; esac
                                printf '%s/%s@%s\\n' "$registry" "$repo" "$digest" >> image-digests.txt
                            done
                        '''
                        archiveArtifacts artifacts: 'image-digests.txt'
                    }
                }
            }
        }
    }
}
