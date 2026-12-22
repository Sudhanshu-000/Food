import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type {
  CreateDishInput,
  UpdateDishInput,
  UpdatePortionsInput,
  ToggleKitchenStatusInput,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  assertLivePhotoFresh,
  PrismaService,
  toNumber,
} from '@ghar-ka-khana/service-kit';

type DishRow = Prisma.DishGetPayload<Record<string, never>>;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeDish(dish: DishRow) {
    return {
      id: dish.id,
      sellerId: dish.sellerId,
      name: dish.name,
      description: dish.description,
      category: dish.category,
      foodType: dish.foodType,
      price: toNumber(dish.price),
      compareAtPrice: dish.compareAtPrice === null ? null : toNumber(dish.compareAtPrice),
      imageUrl: dish.imageUrl,
      imageCapturedAt: dish.imageCapturedAt,
      ingredients: dish.ingredients,
      tags: dish.tags,
      calories: dish.calories,
      spiceLevel: dish.spiceLevel,
      prepTimeMinutes: dish.prepTimeMinutes,
      dailyLimit: dish.dailyLimit,
      availablePortions: dish.availablePortions,
      status: dish.status,
      rejectionReason: dish.rejectionReason,
      approvedAt: dish.approvedAt,
      ratingAverage: toNumber(dish.ratingAverage),
      ratingCount: dish.ratingCount,
      totalOrdered: dish.totalOrdered,
      createdAt: dish.createdAt,
      updatedAt: dish.updatedAt,
    };
  }

  private async requireSeller(userId: string, requireApproved = false) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) {
      throw ApiException.notFound('NOT_FOUND', 'Complete your kitchen profile first');
    }
    if (requireApproved && seller.approvalStatus !== 'APPROVED') {
      throw ApiException.forbidden('ACCOUNT_PENDING_APPROVAL', 'Your kitchen is awaiting admin approval');
    }
    return seller;
  }

  async setKitchenStatus(userId: string, input: ToggleKitchenStatusInput) {
    const seller = await this.requireSeller(userId, input.kitchenStatus === 'ONLINE');
    if (seller.approvalStatus === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your kitchen is suspended. Contact support.');
    }
    const updated = await this.prisma.sellerProfile.update({
      where: { id: seller.id },
      data: { kitchenStatus: input.kitchenStatus },
      select: { id: true, kitchenStatus: true, isAcceptingOrders: true },
    });
    return { sellerId: updated.id, kitchenStatus: updated.kitchenStatus, isAcceptingOrders: updated.isAcceptingOrders };
  }

  async listDishes(
    userId: string,
    query: { status?: string; category?: string; search?: string },
  ) {
    const seller = await this.requireSeller(userId);
    const where: Prisma.DishWhereInput = { sellerId: seller.id };
    if (query.status) where.status = query.status as Prisma.EnumDishStatusFilter['equals'];
    if (query.category) where.category = { equals: query.category, mode: 'insensitive' };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const dishes = await this.prisma.dish.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      take: 200,
    });
    return dishes.map((dish) => this.serializeDish(dish));
  }

  async createDish(userId: string, input: CreateDishInput) {
    const seller = await this.requireSeller(userId);
    assertLivePhotoFresh(
      { ...input.image, capturedAt: new Date(input.image.capturedAt) },
      'Dish photo',
    );
    if (input.compareAtPrice !== undefined && input.compareAtPrice <= input.price) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'compareAtPrice must be greater than price');
    }
    if (input.dailyLimit !== undefined && input.availablePortions > input.dailyLimit) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'availablePortions cannot exceed dailyLimit');
    }
    const dish = await this.prisma.dish.create({
      data: {
        sellerId: seller.id,
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        foodType: input.foodType,
        price: new Prisma.Decimal(input.price),
        compareAtPrice: input.compareAtPrice !== undefined ? new Prisma.Decimal(input.compareAtPrice) : null,
        imageUrl: input.image.url,
        imageCapturedAt: new Date(input.image.capturedAt),
        ingredients: input.ingredients,
        tags: input.tags,
        calories: input.calories ?? null,
        spiceLevel: input.spiceLevel ?? null,
        prepTimeMinutes: input.prepTimeMinutes,
        dailyLimit: input.dailyLimit ?? null,
        availablePortions: input.availablePortions,
        status: 'PENDING_APPROVAL',
      },
    });
    return this.serializeDish(dish);
  }

  async updateDish(userId: string, dishId: string, input: UpdateDishInput) {
    const seller = await this.requireSeller(userId);
    const existing = await this.prisma.dish.findFirst({ where: { id: dishId, sellerId: seller.id } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Dish not found');

    const data: Prisma.DishUpdateInput = {};
    let contentChanged = false;
    const editableKeys: Array<keyof UpdateDishInput> = [
      'name',
      'description',
      'category',
      'foodType',
      'price',
      'compareAtPrice',
      'image',
      'ingredients',
      'tags',
      'calories',
      'spiceLevel',
      'prepTimeMinutes',
      'dailyLimit',
    ];
    for (const key of editableKeys) {
      if (input[key] !== undefined) contentChanged = true;
    }

    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.category !== undefined) data.category = input.category;
    if (input.foodType !== undefined) data.foodType = input.foodType;
    if (input.price !== undefined) data.price = new Prisma.Decimal(input.price);
    if (input.compareAtPrice !== undefined) data.compareAtPrice = new Prisma.Decimal(input.compareAtPrice);
    if (input.ingredients !== undefined) data.ingredients = input.ingredients;
    if (input.tags !== undefined) data.tags = input.tags;
    if (input.calories !== undefined) data.calories = input.calories;
    if (input.spiceLevel !== undefined) data.spiceLevel = input.spiceLevel;
    if (input.prepTimeMinutes !== undefined) data.prepTimeMinutes = input.prepTimeMinutes;
    if (input.dailyLimit !== undefined) data.dailyLimit = input.dailyLimit;
    if (input.availablePortions !== undefined) {
      if (input.dailyLimit !== undefined && input.availablePortions > input.dailyLimit) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'availablePortions cannot exceed dailyLimit');
      }
      data.availablePortions = input.availablePortions;
    }
    if (input.image !== undefined) {
      assertLivePhotoFresh({ ...input.image, capturedAt: new Date(input.image.capturedAt) }, 'Dish photo');
      data.imageUrl = input.image.url;
      data.imageCapturedAt = new Date(input.image.capturedAt);
    }
    if (input.price !== undefined && input.compareAtPrice !== undefined && input.compareAtPrice <= input.price) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'compareAtPrice must be greater than price');
    }

    if (input.isActive === false) {
      data.status = 'ARCHIVED';
    } else if (input.isActive === true && existing.status === 'ARCHIVED') {
      data.status = 'PENDING_APPROVAL';
      data.rejectionReason = null;
      data.approvedAt = null;
      data.approvedBy = { disconnect: true };
    } else if (contentChanged) {
      // Any content edit requires fresh admin approval before going live.
      data.status = 'PENDING_APPROVAL';
      data.rejectionReason = null;
      data.approvedAt = null;
      data.approvedBy = { disconnect: true };
    }

    const updated = await this.prisma.dish.update({ where: { id: existing.id }, data });
    return this.serializeDish(updated);
  }

  async updatePortions(userId: string, dishId: string, input: UpdatePortionsInput) {
    const seller = await this.requireSeller(userId);
    const existing = await this.prisma.dish.findFirst({ where: { id: dishId, sellerId: seller.id } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Dish not found');
    if (existing.dailyLimit !== null && input.availablePortions > existing.dailyLimit) {
      throw ApiException.badRequest(
        'VALIDATION_ERROR',
        `availablePortions cannot exceed dailyLimit (${existing.dailyLimit})`,
      );
    }
    const updated = await this.prisma.dish.update({
      where: { id: existing.id },
      data: {
        availablePortions: input.availablePortions,
        portionsResetAt: new Date(),
        ...(existing.status === 'OUT_OF_STOCK' && input.availablePortions > 0 ? { status: 'APPROVED' } : {}),
      },
    });
    return this.serializeDish(updated);
  }

  async archiveDish(userId: string, dishId: string) {
    const seller = await this.requireSeller(userId);
    const existing = await this.prisma.dish.findFirst({ where: { id: dishId, sellerId: seller.id } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Dish not found');
    const updated = await this.prisma.dish.update({ where: { id: existing.id }, data: { status: 'ARCHIVED' } });
    return this.serializeDish(updated);
  }
}
