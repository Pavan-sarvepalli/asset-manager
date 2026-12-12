# First Jenkins pipeline

Create a classic Pipeline job named asset-manager-basic. In the Pipeline section select Pipeline script, then paste the contents of Jenkinsfile.basic and save. The job runs on the node labeled asset-manager-ci.

1. Git Checkout clones the public review branch using the URL written in the Jenkinsfile.
2. SonarQube Analysis runs the sonar-scanner CLI. Install the Jenkins SonarQube plugin and make the CLI available on the build node's PATH. Create the asset-manager project in SonarQube, put its analysis token in Jenkins Credentials as Secret text, and select that token under Manage Jenkins > System > SonarQube servers. The entry is named asset-manager-sonarqube. Use http://127.0.0.1:9000 when Jenkins and SonarQube run on the same EC2 instance.
3. Docker Build builds the backend and frontend images on the Jenkins node.
4. Push to ECR is optional. It defaults to off. When you opt in, the node needs the AWS CLI, a short-lived AWS identity that can push, and the asset-manager-backend and asset-manager-frontend ECR repositories in ap-south-2.

This learning job sends analysis to SonarQube. It does not wait for a quality gate, enforce coverage, or deploy to EKS. The existing Jenkinsfile contains the expanded pipeline. The ZIP contains the earlier PDF runbook, SonarQube setup, and infrastructure documentation.
