"""Certification knowledge: official provider pages only. Prerequisites are stated as published by providers in
general terms (recommended experience), not exam fees, which change and must be checked on the official page.
(name, provider, url, skills, level, recommended_experience, career_paths)
"""

CERTIFICATIONS = [
    ("AWS Certified Cloud Practitioner", "Amazon Web Services", "https://aws.amazon.com/certification/certified-cloud-practitioner/", ["AWS", "Cloud Computing"], "foundational", "No prior experience required; basic cloud familiarity recommended", ["Cloud Engineer", "DevOps Engineer"]),
    ("AWS Certified Solutions Architect – Associate", "Amazon Web Services", "https://aws.amazon.com/certification/certified-solutions-architect-associate/", ["AWS", "System Design", "Networking"], "associate", "About one year of hands-on AWS experience recommended", ["Cloud Engineer"]),
    ("AWS Certified Machine Learning Engineer – Associate", "Amazon Web Services", "https://aws.amazon.com/certification/certified-machine-learning-engineer-associate/", ["AWS", "Machine Learning", "MLOps"], "associate", "About one year of ML on AWS recommended", ["Machine Learning Engineer"]),
    ("Microsoft Certified: Azure Fundamentals (AZ-900)", "Microsoft", "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/", ["Azure", "Cloud Computing"], "foundational", "None", ["Cloud Engineer"]),
    ("Microsoft Certified: Azure Administrator Associate (AZ-104)", "Microsoft", "https://learn.microsoft.com/en-us/credentials/certifications/azure-administrator/", ["Azure", "Networking"], "associate", "Hands-on Azure administration experience recommended", ["Cloud Engineer", "DevOps Engineer"]),
    ("Microsoft Certified: Power BI Data Analyst Associate (PL-300)", "Microsoft", "https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/", ["Power BI", "DAX", "Data Visualization"], "associate", "Experience preparing and modelling data in Power BI", ["Data Analyst"]),
    ("Google Cloud Associate Cloud Engineer", "Google Cloud", "https://cloud.google.com/learn/certification/cloud-engineer", ["Google Cloud", "Cloud Computing"], "associate", "6+ months building on Google Cloud recommended", ["Cloud Engineer"]),
    ("Google Data Analytics Professional Certificate", "Google / Coursera", "https://grow.google/certificates/data-analytics/", ["Data Analysis", "SQL", "Tableau", "R"], "foundational", "None", ["Data Analyst"]),
    ("Certified Kubernetes Administrator (CKA)", "The Linux Foundation / CNCF", "https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/", ["Kubernetes", "Linux", "Docker"], "professional", "Hands-on Kubernetes experience recommended", ["DevOps Engineer", "Cloud Engineer"]),
    ("HashiCorp Certified: Terraform Associate", "HashiCorp", "https://developer.hashicorp.com/certifications/infrastructure-automation", ["Terraform"], "associate", "Basic terminal skills and some production Terraform exposure", ["DevOps Engineer", "Cloud Engineer"]),
    ("CompTIA Security+", "CompTIA", "https://www.comptia.org/certifications/security", ["Security", "Networking", "Cryptography"], "foundational", "Network+ and two years IT administration with security focus recommended", ["Cybersecurity Analyst"]),
    ("CompTIA Network+", "CompTIA", "https://www.comptia.org/certifications/network", ["Networking"], "foundational", "9–12 months networking experience recommended", ["Cybersecurity Analyst", "Cloud Engineer"]),
    ("ISC2 Certified in Cybersecurity (CC)", "ISC2", "https://www.isc2.org/certifications/cc", ["Security"], "foundational", "None", ["Cybersecurity Analyst"]),
    ("Oracle Certified Professional: Java SE Developer", "Oracle", "https://education.oracle.com/java-se-17-developer/pexam_1Z0-829", ["Java", "Object-Oriented Programming"], "professional", "Java development experience", ["Backend Developer"]),
    ("PCEP – Certified Entry-Level Python Programmer", "Python Institute", "https://pythoninstitute.org/pcep", ["Python"], "foundational", "None", ["Python Developer", "Data Analyst"]),
    ("PCAP – Certified Associate in Python Programming", "Python Institute", "https://pythoninstitute.org/pcap", ["Python", "Object-Oriented Programming"], "associate", "Python programming experience", ["Python Developer", "Data Scientist"]),
    ("TensorFlow Developer Certificate", "Google", "https://www.tensorflow.org/certificate", ["TensorFlow", "Deep Learning"], "associate", "Program status must be checked on the official page", ["Machine Learning Engineer"]),
    ("Professional Scrum Master I (PSM I)", "Scrum.org", "https://www.scrum.org/assessments/professional-scrum-master-i-certification", ["Agile"], "foundational", "None", ["Full Stack Developer", "Backend Developer"]),
]
