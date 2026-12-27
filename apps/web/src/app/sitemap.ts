import type { MetadataRoute } from "next";
import { getLiveCurriculum } from "@/lib/curriculum-service";
import { canonicalUrl } from "@/lib/site";

export const revalidate = 60;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const curriculum = await getLiveCurriculum();
  const entries: MetadataRoute.Sitemap = [
    {
      url: canonicalUrl("/"),
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: canonicalUrl("/docs"),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: canonicalUrl("/docs/sources"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: canonicalUrl("/review"),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: canonicalUrl("/studio"),
      changeFrequency: "weekly",
      priority: 0.85,
    },
    {
      url: canonicalUrl("/principles"),
      changeFrequency: "weekly",
      priority: 0.85,
    },
  ];

  for (const track of curriculum.tracks) {
    entries.push({
      url: canonicalUrl(`/docs/tracks/${track.id}`),
      changeFrequency: "weekly",
      priority: 0.8,
    });
  }

  for (const project of curriculum.projects) {
    entries.push({
      url: canonicalUrl(`/tracks/${project.track_id}/${project.id}`),
      changeFrequency: "weekly",
      priority: 0.9,
    });
    entries.push({
      url: canonicalUrl(`/docs/projects/${project.id}`),
      changeFrequency: "weekly",
      priority: 0.8,
    });
    for (const exSlug of project.exercises) {
      entries.push({
        url: canonicalUrl(`/docs/projects/${project.id}/${exSlug}`),
        changeFrequency: "monthly",
        priority: 0.75,
      });
      entries.push({
        url: canonicalUrl(`/studio/${project.id}/${exSlug}`),
        changeFrequency: "monthly",
        priority: 0.7,
      });
    }
  }

  for (const concept of curriculum.concepts) {
    entries.push({
      url: canonicalUrl(`/docs/concepts/${concept.id}`),
      changeFrequency: "monthly",
      priority: 0.75,
    });
  }

  return entries;
}
