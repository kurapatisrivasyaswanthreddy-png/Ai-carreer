"""Career path knowledge (project-authored, CC BY 4.0).

core: skills that define the role; supporting: skills that strengthen fit. progression: typical next roles.
onet: related O*NET-SOC code for reference (https://www.onetonline.org/), used only as an attribution pointer.
"""

CAREER_PATHS = [
    {
        "name": "Python Developer",
        "onet": "15-1252.00",
        "summary": "Builds back-end services, automation and tooling in Python.",
        "core": ["Python", "SQL", "Git", "REST APIs", "Object-Oriented Programming"],
        "supporting": ["Django", "Flask", "FastAPI", "Testing", "Docker", "Linux", "PostgreSQL"],
        "progression": ["Senior Python Developer", "Backend Engineer", "Software Architect"],
    },
    {
        "name": "Full Stack Developer",
        "onet": "15-1254.00",
        "summary": "Delivers features across the browser UI, APIs and database.",
        "core": ["JavaScript", "HTML", "CSS", "React", "Node.js", "SQL", "Git", "REST APIs"],
        "supporting": ["TypeScript", "Express.js", "PostgreSQL", "MongoDB", "Docker", "Testing", "Next.js"],
        "progression": ["Senior Full Stack Developer", "Tech Lead", "Engineering Manager"],
    },
    {
        "name": "Frontend Developer",
        "onet": "15-1254.00",
        "summary": "Builds accessible, fast user interfaces.",
        "core": ["JavaScript", "HTML", "CSS", "React", "Git"],
        "supporting": ["TypeScript", "Accessibility", "Testing", "Next.js", "Redux", "Tailwind CSS", "UI/UX Design"],
        "progression": ["Senior Frontend Developer", "UI Architect", "Full Stack Developer"],
    },
    {
        "name": "Backend Developer",
        "onet": "15-1252.00",
        "summary": "Designs APIs, data models and services.",
        "core": ["SQL", "REST APIs", "Git", "Database Design", "Object-Oriented Programming"],
        "supporting": ["Python", "Java", "Node.js", "Spring Boot", "Docker", "Microservices", "Redis", "Testing"],
        "progression": ["Senior Backend Engineer", "Software Architect", "Staff Engineer"],
    },
    {
        "name": "Data Analyst",
        "onet": "15-2051.01",
        "summary": "Turns business data into reports, dashboards and decisions.",
        "core": ["SQL", "Excel", "Data Analysis", "Data Visualization", "Statistics"],
        "supporting": ["Python", "Pandas", "Power BI", "Tableau", "Communication", "Business Analysis"],
        "progression": ["Senior Data Analyst", "Analytics Manager", "Data Scientist"],
    },
    {
        "name": "Data Scientist",
        "onet": "15-2051.00",
        "summary": "Builds statistical and machine learning models to answer business questions.",
        "core": ["Python", "Statistics", "Machine Learning", "SQL", "Pandas"],
        "supporting": ["Scikit-learn", "Data Visualization", "Feature Engineering", "Deep Learning", "NLP", "Apache Spark"],
        "progression": ["Senior Data Scientist", "ML Engineer", "Head of Data Science"],
    },
    {
        "name": "Machine Learning Engineer",
        "onet": "15-2051.00",
        "summary": "Trains, deploys and monitors ML models in production.",
        "core": ["Python", "Machine Learning", "Deep Learning", "PyTorch", "MLOps"],
        "supporting": ["TensorFlow", "Docker", "Kubernetes", "AWS", "NLP", "Transformers", "SQL", "Data Structures"],
        "progression": ["Senior ML Engineer", "ML Architect", "AI Research Engineer"],
    },
    {
        "name": "Data Engineer",
        "onet": "15-1243.00",
        "summary": "Builds pipelines and warehouses that make data reliable and available.",
        "core": ["SQL", "Python", "ETL", "Data Warehousing", "Database Design"],
        "supporting": ["Apache Spark", "Apache Airflow", "Apache Kafka", "AWS", "Docker", "Big Data"],
        "progression": ["Senior Data Engineer", "Data Architect", "Platform Engineer"],
    },
    {
        "name": "Cloud Engineer",
        "onet": "15-1241.00",
        "summary": "Designs and operates cloud infrastructure.",
        "core": ["Cloud Computing", "AWS", "Linux", "Networking", "Terraform"],
        "supporting": ["Azure", "Google Cloud", "Docker", "Kubernetes", "Bash", "Python", "Security", "Monitoring"],
        "progression": ["Senior Cloud Engineer", "Cloud Architect", "Site Reliability Engineer"],
    },
    {
        "name": "DevOps Engineer",
        "onet": "15-1244.00",
        "summary": "Automates build, deployment and operations.",
        "core": ["CI/CD", "Docker", "Kubernetes", "Linux", "Git"],
        "supporting": ["Terraform", "Ansible", "AWS", "Monitoring", "Bash", "Python", "Networking"],
        "progression": ["Senior DevOps Engineer", "Site Reliability Engineer", "Platform Architect"],
    },
    {
        "name": "Cybersecurity Analyst",
        "onet": "15-1212.00",
        "summary": "Monitors, detects and responds to security threats.",
        "core": ["Security", "Networking", "SIEM", "Incident Response", "Linux"],
        "supporting": ["Vulnerability Assessment", "Firewalls", "Penetration Testing", "Cryptography", "Python", "Windows Server"],
        "progression": ["Senior Security Analyst", "Security Engineer", "Security Architect"],
    },
    {
        "name": "Mobile Developer",
        "onet": "15-1252.00",
        "summary": "Builds native or cross-platform mobile apps.",
        "core": ["Git", "REST APIs", "Object-Oriented Programming"],
        "supporting": ["Android", "Kotlin", "iOS", "Swift", "Flutter", "React Native", "Testing", "UI/UX Design"],
        "progression": ["Senior Mobile Developer", "Mobile Architect", "Tech Lead"],
    },
]
